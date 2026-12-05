import type { Fund, Invoice, RateEntry, Setting, StoredFile, Tour } from '../domain/types.ts';
import { entryBytes, entryText, readZip, writeZip, type ZipInput } from '../excel/zip.ts';
import { getDB } from './db.ts';
import { sha256Hex } from './ids.ts';
import { extOf } from './repo.ts';

export const BACKUP_APP = 'kambira';
export const BACKUP_FORMAT = 2;

/** Ajustes que NUNCA salen del dispositivo (la clave de la IA). */
export const PRIVATE_SETTINGS = new Set(['ai', 'probe']);
/** Ajustes que solo se incluyen si el usuario lo pide. */
export const OPTIONAL_SETTINGS = new Set(['itfTemplate']);

interface FileEntry {
  id: string;
  name: string;
  type: string;
  size: number;
  sha256: string;
  createdAt: string;
  path: string;
}

export interface BackupData {
  app: typeof BACKUP_APP;
  format: number;
  exportedAt: string;
  tours: Tour[];
  invoices: Invoice[];
  rates: RateEntry[];
  funds: Fund[];
  settings: Setting[];
  files: FileEntry[];
}

/** Respaldo leído y listo para restaurar. */
export interface ParsedBackup {
  source: 'kambira' | 'legacy';
  exportedAt: string;
  tours: Tour[];
  invoices: Invoice[];
  rates: RateEntry[];
  funds: Fund[];
  settings: Setting[];
  files: StoredFile[];
  /** Avisos no bloqueantes (archivos faltantes, datos corregidos…). */
  warnings: string[];
}

/** `instanceof` falla con búferes que vienen de IndexedDB (otro contexto). */
const isArrayBuffer = (x: unknown): x is ArrayBuffer =>
  Object.prototype.toString.call(x) === '[object ArrayBuffer]';

/** Las plantillas se guardan como ArrayBuffer: en JSON viajan en base64. */
const encodeSetting = (s: Setting): Setting => {
  const v = s.value as { data?: unknown } | null;
  if (v && typeof v === 'object' && isArrayBuffer(v.data))
    return { key: s.key, value: { ...v, data: { $b64: toB64(new Uint8Array(v.data)) } } };
  return s;
};
const decodeSetting = (s: Setting): Setting => {
  const v = s.value as { data?: { $b64?: string } } | null;
  if (v && typeof v === 'object' && v.data && typeof v.data.$b64 === 'string')
    return { key: s.key, value: { ...v, data: fromB64(v.data.$b64).buffer } };
  return s;
};

export function toB64(u8: Uint8Array): string {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000)
    s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(s);
}
export function fromB64(b64: string): Uint8Array {
  const s = atob(b64);
  const u8 = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i);
  return u8;
}

/** ZIP completo: data.json + files/<id>.<ext> (originales sin comprimir, byte a byte). */
export async function buildBackup(opts: { includeTemplate?: boolean } = {}): Promise<Uint8Array> {
  const db = getDB();
  const [tours, invoices, rates, funds, settings] = await Promise.all([
    db.tours.toArray(),
    db.invoices.toArray(),
    db.rates.toArray(),
    db.funds.toArray(),
    db.settings.toArray(),
  ]);
  const ents: ZipInput[] = [];
  const files: FileEntry[] = [];
  await db.files.each((f) => {
    const path = `files/${f.id}.${extOf(f.type)}`;
    files.push({
      id: f.id,
      name: f.name,
      type: f.type,
      size: f.size,
      sha256: f.sha256,
      createdAt: f.createdAt,
      path,
    });
    ents.push({ name: path, data: new Uint8Array(f.data), store: true });
  });
  const data: BackupData = {
    app: BACKUP_APP,
    format: BACKUP_FORMAT,
    exportedAt: new Date().toISOString(),
    tours,
    invoices,
    rates,
    funds,
    settings: settings
      .filter(
        (s) =>
          !PRIVATE_SETTINGS.has(s.key) && (opts.includeTemplate || !OPTIONAL_SETTINGS.has(s.key)),
      )
      .map(encodeSetting),
    files,
  };
  return writeZip([
    { name: 'data.json', data: new TextEncoder().encode(JSON.stringify(data, null, 1)) },
    ...ents,
  ]);
}

/** Lee un respaldo propio. Verifica la huella SHA-256 de cada archivo. */
export async function parseKambira(
  raw: Record<string, unknown>,
  ents: ReturnType<typeof readZip>,
): Promise<ParsedBackup> {
  const d = raw as unknown as BackupData;
  if (d.format > BACKUP_FORMAT)
    throw new Error('El respaldo es de una versión más nueva de la app. Actualiza la app primero.');
  for (const k of ['tours', 'invoices', 'rates', 'funds', 'settings', 'files'] as const)
    if (!Array.isArray(d[k])) throw new Error(`El respaldo está incompleto (falta «${k}»).`);
  const warnings: string[] = [];
  const files: StoredFile[] = [];
  for (const f of d.files) {
    const e = ents.find((x) => x.name === f.path);
    if (!e) {
      warnings.push(`Falta el archivo ${f.name} en el respaldo.`);
      continue;
    }
    const bytes = entryBytes(e);
    const data = bytes.slice().buffer;
    const sha = await sha256Hex(data);
    if (f.sha256 && sha !== f.sha256)
      throw new Error(`El archivo ${f.name} está dañado (la huella no coincide).`);
    files.push({
      id: f.id,
      name: f.name,
      type: f.type,
      size: bytes.length,
      sha256: sha,
      createdAt: f.createdAt,
      data,
    });
  }
  return {
    source: 'kambira',
    exportedAt: d.exportedAt,
    tours: d.tours,
    invoices: d.invoices,
    rates: d.rates,
    funds: d.funds,
    settings: d.settings.filter((s) => !PRIVATE_SETTINGS.has(s.key)).map(decodeSetting),
    files,
    warnings,
  };
}

/** Lee un ZIP de respaldo: de esta app o del prototipo anterior (data.json + files/). */
export async function readBackup(bytes: Uint8Array): Promise<ParsedBackup> {
  const ents = readZip(bytes);
  const dj = ents.find((e) => e.name === 'data.json');
  if (!dj) throw new Error('El archivo no contiene data.json: no es un respaldo.');
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(entryText(dj)) as Record<string, unknown>;
  } catch {
    throw new Error('data.json está dañado.');
  }
  if (raw.app === BACKUP_APP) return parseKambira(raw, ents);
  if (raw.app === 'Liquidacion_Gira') {
    const { migrateLegacy } = await import('./legacy.ts');
    return migrateLegacy(raw, ents);
  }
  throw new Error('No es un respaldo de esta aplicación ni de la versión anterior.');
}

export type RestoreMode = 'merge' | 'replace';
type Kind = 'tours' | 'invoices' | 'files' | 'rates' | 'funds';

export interface RestoreRow {
  kind: Kind;
  label: string;
  inBackup: number;
  added: number;
  replaced: number;
  /** Datos actuales que se perderán (solo en «reemplazar»). */
  removed: number;
}

const LABEL: Record<Kind, string> = {
  tours: 'Giras',
  invoices: 'Facturas',
  files: 'Documentos originales',
  rates: 'Tipos de cambio',
  funds: 'Movimientos de fondos',
};

/** Vista previa: qué se agrega, qué se reemplaza y qué se borra, sin tocar nada. */
export async function previewRestore(b: ParsedBackup, mode: RestoreMode): Promise<RestoreRow[]> {
  const db = getDB();
  const current: Record<Kind, string[]> = {
    tours: (await db.tours.toCollection().primaryKeys()) as string[],
    invoices: (await db.invoices.toCollection().primaryKeys()) as string[],
    files: (await db.files.toCollection().primaryKeys()) as string[],
    rates: (await db.rates.toCollection().primaryKeys()) as string[],
    funds: (await db.funds.toCollection().primaryKeys()) as string[],
  };
  return (Object.keys(LABEL) as Kind[]).map((kind) => {
    const ids = new Set(current[kind]);
    const incoming = b[kind].map((x) => x.id);
    const replaced = incoming.filter((id) => ids.has(id)).length;
    const inc = new Set(incoming);
    return {
      kind,
      label: LABEL[kind],
      inBackup: incoming.length,
      added: incoming.length - replaced,
      replaced,
      removed: mode === 'replace' ? current[kind].filter((id) => !inc.has(id)).length : 0,
    };
  });
}

/**
 * Restaura en UNA transacción: si algo falla, no se cambia nada.
 * «merge» agrega y reemplaza por id; «replace» borra todo lo actual primero.
 * La clave de la IA y otros ajustes privados del dispositivo se conservan siempre.
 */
export async function restoreBackup(b: ParsedBackup, mode: RestoreMode): Promise<void> {
  const db = getDB();
  await db.transaction(
    'rw',
    [db.tours, db.invoices, db.files, db.rates, db.funds, db.settings],
    async () => {
      if (mode === 'replace') {
        await Promise.all([
          db.tours.clear(),
          db.invoices.clear(),
          db.files.clear(),
          db.rates.clear(),
          db.funds.clear(),
        ]);
        const keep = await db.settings.toArray();
        await db.settings.bulkDelete(
          keep.filter((s) => !PRIVATE_SETTINGS.has(s.key)).map((s) => s.key),
        );
      }
      await db.files.bulkPut(b.files);
      await db.tours.bulkPut(b.tours);
      // Al combinar, un ID F-00001 del respaldo puede estar ya en uso por OTRA factura: se renumera.
      const existing = await db.invoices.toArray();
      const owner = new Map(existing.map((e) => [e.docId, e.id]));
      let next = Math.max(
        0,
        ...existing.concat(b.invoices).map((e) => Number(/^F-(\d+)$/.exec(e.docId)?.[1] ?? 0)),
      );
      const incoming = b.invoices.map((e) => {
        const o = owner.get(e.docId);
        return o && o !== e.id ? { ...e, docId: `F-${String(++next).padStart(5, '0')}` } : e;
      });
      await db.invoices.bulkPut(incoming);
      await db.rates.bulkPut(b.rates);
      await db.funds.bulkPut(b.funds);
      // Al combinar se conserva la gira activa actual.
      const settings = b.settings.filter(
        (s) =>
          !PRIVATE_SETTINGS.has(s.key) &&
          s.key !== 'docSeq' &&
          !(mode === 'merge' && s.key === 'currentTour'),
      );
      await db.settings.bulkPut(settings);
      // El correlativo F-00001 nunca retrocede: queda en el mayor entre el actual y el respaldo.
      const cur = ((await db.settings.get('docSeq'))?.value as number | undefined) ?? 0;
      const fromBackup =
        (b.settings.find((s) => s.key === 'docSeq')?.value as number | undefined) ?? 0;
      const maxDoc = Math.max(
        0,
        ...(await db.invoices.toArray()).map((e) => Number(/^F-(\d+)$/.exec(e.docId)?.[1] ?? 0)),
      );
      await db.settings.put({
        key: 'docSeq',
        value: Math.max(mode === 'replace' ? 0 : cur, fromBackup, maxDoc),
      });
      if (!(await db.settings.get('currentTour')) && b.tours[0])
        await db.settings.put({ key: 'currentTour', value: b.tours[0].id });
    },
  );
}

export const backupFileName = (d = new Date()): string =>
  `Respaldo_Kambira_${d.toISOString().slice(0, 10)}.zip`;
