import { formatDocId } from '../domain/rules.ts';
import type { Invoice, Setting, StoredFile, StoredFileMeta, Tour } from '../domain/types.ts';
import { getDB } from './db.ts';
import { nowISO, sha256Hex, uid } from './ids.ts';

/* ---------------- Ajustes ---------------- */

export async function getSetting<T>(key: string): Promise<T | undefined> {
  return (await getDB().settings.get(key))?.value as T | undefined;
}

export async function setSetting<T>(key: string, value: T): Promise<void> {
  await getDB().settings.put({ key, value } satisfies Setting<T>);
}

/* ---------------- Giras ---------------- */

export function newTour(p: Partial<Tour> = {}): Tour {
  const t = nowISO();
  return {
    id: uid(),
    name: '',
    coach: '',
    period: defaultPeriod(),
    claimNo: '',
    defaultCountry: '',
    team: '',
    createdAt: t,
    updatedAt: t,
    ...p,
  };
}

export function defaultPeriod(d = new Date()): string {
  const m = [
    'JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER',
    'OCTOBER', 'NOVEMBER', 'DECEMBER',
  ][d.getMonth()]; // prettier-ignore
  return `${m}-${String(d.getFullYear()).slice(2)}`;
}

/** Guarda la gira y, si es nueva, la deja como gira activa. Resuelve solo cuando se confirmó. */
export async function saveTour(t: Tour, makeCurrent = false): Promise<Tour> {
  const db = getDB();
  const rec = { ...t, updatedAt: nowISO() };
  await db.transaction('rw', db.tours, db.settings, async () => {
    await db.tours.put(rec);
    if (makeCurrent) await db.settings.put({ key: 'currentTour', value: rec.id });
  });
  return rec;
}

/** Elimina la gira con sus facturas, archivos y fondos. */
export async function deleteTour(id: string): Promise<void> {
  const db = getDB();
  await db.transaction('rw', [db.tours, db.invoices, db.files, db.funds, db.settings], async () => {
    const inv = await db.invoices.where('tourId').equals(id).toArray();
    await db.files.bulkDelete(inv.flatMap((e) => e.fileIds));
    await db.invoices.bulkDelete(inv.map((e) => e.id));
    await db.funds.where('tourId').equals(id).delete();
    await db.tours.delete(id);
    const cur = await db.settings.get('currentTour');
    if (cur?.value === id) {
      const next = await db.tours.orderBy('createdAt').first();
      await db.settings.put({ key: 'currentTour', value: next?.id ?? null });
    }
  });
}

/* ---------------- Archivos ---------------- */

const EXT_TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  heic: 'image/heic',
  heif: 'image/heif',
};

export const mimeOf = (f: { type: string; name: string }): string =>
  f.type || EXT_TYPES[f.name.split('.').pop()?.toLowerCase() ?? ''] || 'application/octet-stream';

export const extOf = (type: string): string =>
  ({
    'image/jpeg': 'jpg',
    'image/png': 'png',
    'image/webp': 'webp',
    'image/heic': 'heic',
    'image/heif': 'heif',
    'application/pdf': 'pdf',
  })[type] ?? 'bin';

/** Lee el archivo original byte a byte y calcula su huella. No modifica el contenido. */
export async function prepareFile(file: File): Promise<StoredFile> {
  const data = await file.arrayBuffer();
  return {
    id: uid(),
    name: file.name || 'comprobante',
    type: mimeOf(file),
    size: data.byteLength,
    sha256: await sha256Hex(data),
    data,
    createdAt: nowISO(),
  };
}

export const getFile = (id: string): Promise<StoredFile | undefined> => getDB().files.get(id);

export async function fileMetas(ids: readonly string[]): Promise<StoredFileMeta[]> {
  const files = await getDB().files.bulkGet([...ids]);
  return files.filter((f): f is StoredFile => !!f).map(({ data: _d, ...m }) => m);
}

/* ---------------- Facturas ---------------- */

/** Número de recibo correlativo por gira (columna C). */
export async function nextReceipt(tourId: string): Promise<string> {
  const list = await getDB().invoices.where('tourId').equals(tourId).toArray();
  let mx = 0;
  for (const e of list) if (/^\d+$/.test(e.receipt)) mx = Math.max(mx, Number(e.receipt));
  return String(mx + 1);
}

/**
 * Guarda una factura nueva con su archivo en UNA transacción, asignando el ID F-00001
 * correlativo (que nunca se reutiliza). Si algo falla, no queda nada a medias.
 */
export async function addInvoice(
  draft: Omit<Invoice, 'docId' | 'receipt'> & { receipt?: string },
  file: StoredFile | null,
): Promise<Invoice> {
  const db = getDB();
  return db.transaction('rw', [db.invoices, db.files, db.settings], async () => {
    const seq = ((await db.settings.get('docSeq'))?.value as number | undefined) ?? 0;
    const receipt = draft.receipt || (await nextReceipt(draft.tourId));
    const rec: Invoice = { ...draft, receipt, docId: formatDocId(seq + 1) };
    if (file) {
      await db.files.put(file);
      if (!rec.fileIds.includes(file.id)) rec.fileIds = [file.id, ...rec.fileIds];
      rec.fileHash ||= file.sha256;
    }
    await db.invoices.add(rec);
    await db.settings.put({ key: 'docSeq', value: seq + 1 });
    return rec;
  });
}

export async function saveInvoice(e: Invoice): Promise<Invoice> {
  const rec = { ...e, updatedAt: nowISO() };
  await getDB().invoices.put(rec);
  return rec;
}

export async function saveInvoices(list: readonly Invoice[]): Promise<void> {
  const t = nowISO();
  await getDB().invoices.bulkPut(list.map((e) => ({ ...e, updatedAt: t })));
}

/** Elimina una factura y sus archivos, y limpia las referencias de duplicado hacia ella. */
export async function deleteInvoice(id: string): Promise<void> {
  const db = getDB();
  await db.transaction('rw', db.invoices, db.files, async () => {
    const e = await db.invoices.get(id);
    if (!e) return;
    await db.files.bulkDelete(e.fileIds);
    await db.invoices.delete(id);
    await db.invoices
      .filter((x) => x.dupOf === id)
      .modify((x) => {
        x.dupOf = null;
        x.dupWhy = '';
      });
  });
}

/**
 * «Es la misma»: une las fotos de `dropId` en `keepId` (sin perder ningún archivo) y elimina
 * el registro sobrante. Se completan los datos vacíos del que se conserva.
 */
export async function mergeInvoices(keepId: string, dropId: string): Promise<Invoice> {
  const db = getDB();
  return db.transaction('rw', db.invoices, async () => {
    const keep = await db.invoices.get(keepId);
    const drop = await db.invoices.get(dropId);
    if (!keep || !drop) throw new Error('La factura ya no existe.');
    const merged: Invoice = { ...keep };
    merged.fileIds = [...new Set([...keep.fileIds, ...drop.fileIds])];
    merged.issueDate ??= drop.issueDate;
    merged.issueTime ??= drop.issueTime;
    merged.country ??= drop.country;
    merged.currency ??= drop.currency;
    merged.total ??= drop.total;
    merged.merchant ||= drop.merchant;
    merged.invoiceNo ||= drop.invoiceNo;
    if (merged.dupOf === dropId) {
      merged.dupOf = null;
      merged.dupWhy = '';
    }
    merged.updatedAt = nowISO();
    await db.invoices.put(merged);
    await db.invoices.delete(dropId);
    await db.invoices
      .filter((x) => x.dupOf === dropId)
      .modify((x) => {
        x.dupOf = null;
        x.dupWhy = '';
      });
    return merged;
  });
}

/** Adjunta documentos originales a una factura existente (p. ej. el comprobante de un gasto manual). */
export async function attachFiles(
  invoiceId: string,
  files: readonly StoredFile[],
): Promise<Invoice> {
  const db = getDB();
  return db.transaction('rw', db.invoices, db.files, async () => {
    const e = await db.invoices.get(invoiceId);
    if (!e) throw new Error('La factura ya no existe.');
    await db.files.bulkPut([...files]);
    const rec: Invoice = {
      ...e,
      fileIds: [...e.fileIds, ...files.map((f) => f.id)],
      fileHash: e.fileHash || files[0]?.sha256 || '',
      updatedAt: nowISO(),
    };
    await db.invoices.put(rec);
    return rec;
  });
}

/** Quita un documento de la factura y lo borra. */
export async function detachFile(invoiceId: string, fileId: string): Promise<void> {
  const db = getDB();
  await db.transaction('rw', db.invoices, db.files, async () => {
    const e = await db.invoices.get(invoiceId);
    if (!e) return;
    const fileIds = e.fileIds.filter((x) => x !== fileId);
    const first = fileIds[0] ? await db.files.get(fileIds[0]) : undefined;
    await db.files.delete(fileId);
    await db.invoices.put({ ...e, fileIds, fileHash: first?.sha256 ?? '', updatedAt: nowISO() });
  });
}

/** «No es duplicado»: se recuerda para no volver a preguntar. */
export async function markNotDuplicate(id: string): Promise<void> {
  const db = getDB();
  await db.transaction('rw', db.invoices, async () => {
    const e = await db.invoices.get(id);
    if (!e?.dupOf) return;
    await db.invoices.put({
      ...e,
      notDup: [...new Set([...e.notDup, e.dupOf])],
      dupOf: null,
      dupWhy: '',
      updatedAt: nowISO(),
    });
  });
}

/* ---------------- Almacenamiento del navegador ---------------- */

export interface StorageInfo {
  usage: number;
  quota: number;
  persisted: boolean;
}

export async function storageInfo(): Promise<StorageInfo | null> {
  if (!navigator.storage?.estimate) return null;
  const e = await navigator.storage.estimate();
  const persisted = (await navigator.storage.persisted?.()) ?? false;
  return { usage: e.usage ?? 0, quota: e.quota ?? 0, persisted };
}

/** Pide al navegador que no borre los datos por falta de espacio. */
export async function requestPersistence(): Promise<boolean> {
  try {
    return (await navigator.storage?.persist?.()) ?? false;
  } catch {
    return false;
  }
}

/** Comprueba que se puede escribir y leer de vuelta antes de dar nada por guardado. */
export async function probeStorage(): Promise<void> {
  const v = Date.now();
  await setSetting('probe', v);
  if ((await getSetting<number>('probe')) !== v)
    throw new Error('La prueba de escritura no se pudo leer de vuelta.');
}
