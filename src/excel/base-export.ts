import { groupLabel, PAY_METHODS } from '../domain/categories.ts';
import { countryName } from '../domain/geo.ts';
import { round2 } from '../domain/money.ts';
import { docName, STATUS_LABEL, statusOf } from '../domain/rules.ts';
import type { Invoice, StoredFileMeta, Tour } from '../domain/types.ts';
import { buildXlsx, type Cell } from './xlsx.ts';
import { writeZip, type ZipInput } from './zip.ts';

const READ_LABEL: Record<string, string> = {
  ia: 'IA',
  local: 'OCR local',
  'pdf-texto': 'PDF texto',
  'pdf-ocr': 'PDF OCR',
  manual: 'Manual',
  none: 'Sin lectura',
};

interface Ctx {
  tours: readonly Tour[];
  all: readonly Invoice[];
  files: Readonly<Record<string, StoredFileMeta>>;
}

const num = (v: number | null): Cell => v ?? '';

const COLS: readonly [string, number, (e: Invoice, c: Ctx) => Cell][] = [
  ['ID', 10, (e) => e.docId],
  ['Nombre del documento', 44, (e) => docName(e)],
  ['Estado', 18, (e, c) => STATUS_LABEL[statusOf(e, c.all)]],
  ['Gira', 24, (e, c) => c.tours.find((t) => t.id === e.tourId)?.name ?? ''],
  ['Fecha de emisión', 13, (e) => e.issueDate ?? ''],
  ['Hora de emisión', 10, (e) => e.issueTime ?? ''],
  ['Año', 7, (e) => (e.issueDate ? Number(e.issueDate.slice(0, 4)) : '')],
  ['Mes', 6, (e) => (e.issueDate ? Number(e.issueDate.slice(5, 7)) : '')],
  ['País', 22, (e) => (e.country ? countryName(e.country) : '')],
  ['Establecimiento', 26, (e) => e.merchant],
  ['Nº factura', 16, (e) => e.invoiceNo],
  ['Nº recibo (columna C)', 10, (e) => e.receipt],
  ['Categoría', 18, (e) => groupLabel(e)],
  ['Concepto', 18, (e) => e.concept],
  ['Descripción', 40, (e) => e.items || e.detail],
  ['Moneda', 8, (e) => e.currency ?? ''],
  ['Subtotal', 12, (e) => num(e.subtotal)],
  ['Impuestos', 11, (e) => num(e.tax)],
  ['Descuentos', 11, (e) => num(e.discount)],
  ['Propina', 10, (e) => num(e.tip)],
  ['Total', 12, (e) => num(e.total)],
  ['Método de pago', 14, (e) => (e.payMethod ? PAY_METHODS[e.payMethod] : '')],
  ['Archivo original', 28, (e, c) => c.files[e.fileIds[0] ?? '']?.name ?? ''],
  ['Huella SHA-256', 20, (e) => e.fileHash],
  ['Cargada al sistema', 19, (e) => e.uploadedAt.replace('T', ' ').slice(0, 16)],
  ['Lectura', 10, (e) => READ_LABEL[e.readVia] ?? ''],
];

/** Totales por moneda, siempre en moneda original (nunca se mezclan monedas). */
export function totalsByCurrency(
  list: readonly Invoice[],
): { currency: string; count: number; total: number }[] {
  const by = new Map<string, { count: number; total: number }>();
  for (const e of list) {
    if (e.total == null) continue;
    const k = e.currency ?? '—';
    const x = by.get(k) ?? { count: 0, total: 0 };
    x.count++;
    x.total += e.total;
    by.set(k, x);
  }
  return [...by.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([currency, v]) => ({ currency, count: v.count, total: round2(v.total) }));
}

export function baseWorkbook(list: readonly Invoice[], ctx: Ctx): Uint8Array {
  const rows: Cell[][] = [COLS.map((c) => c[0]), ...list.map((e) => COLS.map((c) => c[2](e, ctx)))];
  const sum: Cell[][] = [
    ['Moneda', 'Facturas', 'Total en moneda original'],
    ...totalsByCurrency(list).map((t) => [t.currency, t.count, t.total]),
  ];
  return buildXlsx([
    { name: 'Facturas', rows, widths: COLS.map((c) => c[1]) },
    { name: 'Totales por moneda', rows: sum, widths: [10, 10, 24] },
  ]);
}

/** ZIP con el Excel y los originales renombrados con el nombre estándar (copiados sin cambios). */
export async function baseZip(
  list: readonly Invoice[],
  ctx: Ctx,
  xlsxName: string,
  getData: (fileId: string) => Promise<{ type: string; data: ArrayBuffer } | undefined>,
  extOf: (type: string) => string,
): Promise<Uint8Array> {
  const ents: ZipInput[] = [{ name: xlsxName, data: baseWorkbook(list, ctx) }];
  for (const e of list)
    for (let j = 0; j < e.fileIds.length; j++) {
      const f = await getData(e.fileIds[j] ?? '');
      if (!f) continue;
      ents.push({
        name: `Documentos/${docName(e)}${j ? `_${j + 1}` : ''}.${extOf(f.type)}`,
        data: new Uint8Array(f.data),
        store: true,
      });
    }
  return writeZip(ents);
}
