import { isCat, type CatKey, type PayMethod, type TeamChoice } from '../domain/categories.ts';
import { TEMPLATE_CURRENCIES } from '../domain/data/template-lists.ts';
import { COUNTRY_BY, isCurrency } from '../domain/geo.ts';
import { formatDocId } from '../domain/rules.ts';
import type {
  AppliedRate,
  ConfMap,
  Fund,
  FundKind,
  Invoice,
  RateEntry,
  ReadVia,
  StoredFile,
  TeamDefault,
  Tour,
} from '../domain/types.ts';
import { entryBytes, type ZipEntry } from '../excel/zip.ts';
import type { ParsedBackup } from './backup.ts';
import { sha256Hex } from './ids.ts';

/**
 * Migra un respaldo del prototipo (Tennis_Expense_Manager_V2.html, data.json con app
 * «Liquidacion_Gira», version 1) al esquema actual:
 * - monedas y países pasan de los nombres de la plantilla («Costa Rican Colon», «CRI-Costa-Rica»)
 *   a códigos ISO (CRC, CRI);
 * - review: true/false → estado «review» / «validated»;
 * - montos NaN → null; los archivos se verifican y reciben su huella SHA-256.
 */

type Raw = Record<string, unknown>;
const CUR_BY_TEMPLATE = new Map(TEMPLATE_CURRENCIES.map(([name, code]) => [name, code]));

const str = (v: unknown): string => (typeof v === 'string' ? v : '');
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const arr = (v: unknown): Raw[] => (Array.isArray(v) ? (v as Raw[]) : []);

export const legacyCurrency = (v: unknown): string | null => {
  const s = str(v);
  if (!s) return null;
  if (isCurrency(s)) return s;
  const code = CUR_BY_TEMPLATE.get(s);
  return code && isCurrency(code) ? code : null;
};

export const legacyCountry = (v: unknown): string | null => {
  const iso3 = str(v).slice(0, 3).toUpperCase();
  return COUNTRY_BY[iso3] ? iso3 : null;
};

function legacyRate(v: unknown): AppliedRate | null {
  const r = v as { usdPerUnit?: unknown; mode?: unknown; input?: unknown } | null;
  const u = num(r?.usdPerUnit);
  if (!r || !u || u <= 0) return null;
  const mode = r.mode === 'usdPerLocal' ? 'usdPerLocal' : 'localPerUsd';
  return { usdPerUnit: u, mode, input: num(r.input) ?? (mode === 'localPerUsd' ? 1 / u : u) };
}

const TEAMS = new Set(['fem', 'masc', 'mixto', 'staff', 'todos', '-']);
const PAY = new Set(['tarjeta', 'efectivo', 'transferencia', 'app', 'mixto']);
const VIA = new Set(['local', 'pdf-texto', 'pdf-ocr', 'ia', 'manual', 'none']);

export async function migrateLegacy(raw: Raw, ents: ZipEntry[]): Promise<ParsedBackup> {
  const warnings: string[] = [];
  const now = new Date().toISOString();

  // Archivos
  const files: StoredFile[] = [];
  for (const f of arr(raw.files)) {
    const path = str(f.path);
    const e = ents.find((x) => x.name === path);
    if (!e) {
      warnings.push(`Falta el archivo ${str(f.name) || path} en el respaldo.`);
      continue;
    }
    const bytes = entryBytes(e);
    const data = bytes.slice().buffer;
    files.push({
      id: str(f.id),
      name: str(f.name) || 'comprobante',
      type: str(f.type) || 'application/octet-stream',
      size: bytes.length,
      sha256: await sha256Hex(data),
      data,
      createdAt: str(f.createdAt) || now,
    });
  }
  const shaOf = new Map(files.map((f) => [f.id, f.sha256]));

  // Giras
  const tours: Tour[] = arr(raw.tours).map((t) => ({
    id: str(t.id),
    name: str(t.name) || 'Gira',
    coach: str(t.coach),
    period: str(t.period),
    claimNo: str(t.claimNo),
    defaultCountry: legacyCountry(t.defaultCountry) ?? '',
    team: (TEAMS.has(str(t.team)) && t.team !== '-' ? str(t.team) : '') as TeamDefault,
    createdAt: str(t.createdAt) || now,
    updatedAt: str(t.updatedAt) || now,
  }));

  // Facturas (gastos)
  let seq = 0;
  const used = new Set<string>();
  const raws = arr(raw.expenses).sort((a, b) => str(a.createdAt).localeCompare(str(b.createdAt)));
  for (const e of raws) {
    const n = /^F-(\d+)$/.exec(str(e.docId));
    if (n) seq = Math.max(seq, Number(n[1]));
  }
  const invoices: Invoice[] = raws.map((e) => {
    let docId = str(e.docId);
    if (!/^F-\d+$/.test(docId) || used.has(docId)) docId = formatDocId(++seq);
    used.add(docId);
    const fileIds = [
      str(e.fileId),
      ...(Array.isArray(e.extraFiles) ? (e.extraFiles as string[]) : []),
    ].filter((id) => id && files.some((f) => f.id === id));
    const currency = legacyCurrency(e.currency);
    if (e.currency && !currency)
      warnings.push(`${docId}: moneda «${str(e.currency)}» no reconocida.`);
    const cat = isCat(e.cat) ? (e.cat as CatKey) : '';
    const conf = (e.conf && typeof e.conf === 'object' ? e.conf : {}) as ConfMap;
    const created = str(e.createdAt) || now;
    return {
      id: str(e.id),
      docId,
      tourId: str(e.tourId),
      state: e.review ? 'review' : 'validated',
      issueDate: /^\d{4}-\d{2}-\d{2}$/.test(str(e.date)) ? str(e.date) : null,
      issueTime: /^\d{2}:\d{2}$/.test(str(e.time)) ? str(e.time) : null,
      receipt: str(e.receipt),
      merchant: str(e.merchant),
      invoiceNo: str(e.invoiceNo),
      country: legacyCountry(e.country),
      currency,
      subtotal: num(e.subtotal),
      tax: num(e.tax),
      discount: num(e.discount),
      tip: num(e.tip),
      total: num(e.amount),
      totalCandidates: Array.isArray(e.amtCands)
        ? (e.amtCands as unknown[]).filter((x): x is number => num(x) !== null)
        : [],
      totalConfirmed: !!e.amtOk || !e.review,
      printedRate: num(e.printedRate) ?? 0,
      payMethod: (PAY.has(str(e.payMethod)) ? str(e.payMethod) : '') as PayMethod,
      cat,
      team: (TEAMS.has(str(e.team)) ? str(e.team) : '') as TeamChoice,
      catHint: e.catHint === 'comida' ? 'comida' : '',
      concept: str(e.concept).slice(0, 17),
      detail: str(e.detail),
      detailManual: !!e.detailManual,
      items: str(e.items),
      conf,
      readVia: (VIA.has(str(e.readVia)) ? str(e.readVia) : 'manual') as ReadVia,
      ocrText: str(e.ocrText),
      fileIds,
      fileHash: str(e.fileHash) || shaOf.get(fileIds[0] ?? '') || '',
      dupOf: str(e.dupOf) || null,
      dupWhy: str(e.dupWhy),
      notDup: Array.isArray(e.notDup) ? (e.notDup as string[]) : [],
      rate: legacyRate(e.rate),
      uploadedAt: str(e.uploadedAt) || created,
      createdAt: created,
      updatedAt: str(e.updatedAt) || created,
      validatedAt: e.review ? null : str(e.validatedAt) || str(e.updatedAt) || created,
    };
  });
  const missingFiles = raws.filter(
    (e) => str(e.fileId) && !files.some((f) => f.id === str(e.fileId)),
  ).length;
  if (missingFiles)
    warnings.push(`${missingFiles} factura(s) quedan sin su documento (no venía en el respaldo).`);

  // Fondos
  const funds: Fund[] = [];
  for (const f of arr(raw.funds)) {
    const currency = legacyCurrency(f.currency);
    const rate = legacyRate(f.rate);
    const amount = num(f.amount);
    const kind = str(f.kind) as FundKind;
    if (
      !currency ||
      !rate ||
      amount === null ||
      !['prev', 'itf', 'other', 'returned'].includes(kind)
    ) {
      warnings.push(`Movimiento de fondos del ${str(f.date)} omitido: datos incompletos.`);
      continue;
    }
    funds.push({
      id: str(f.id),
      tourId: str(f.tourId),
      kind,
      date: str(f.date),
      source: str(f.source),
      currency,
      amount,
      rate,
      createdAt: str(f.createdAt) || now,
      updatedAt: str(f.updatedAt) || now,
    });
  }

  // Tipos de cambio
  const rates: RateEntry[] = [];
  for (const r of arr(raw.rates)) {
    const currency = legacyCurrency(r.currency);
    const rate = legacyRate(r);
    if (!currency || !rate || !str(r.date)) continue;
    rates.push({
      id: str(r.id),
      currency,
      date: str(r.date),
      ...rate,
      note: str(r.note),
      createdAt: str(r.createdAt) || now,
    });
  }

  return {
    source: 'legacy',
    exportedAt: str(raw.exportedAt) || now,
    tours,
    invoices,
    rates,
    funds,
    settings: [{ key: 'docSeq', value: seq }],
    files,
    warnings,
  };
}
