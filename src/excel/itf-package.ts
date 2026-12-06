import { fmtAmount } from '../domain/money.ts';
import { asciiName, safeFileName } from '../domain/text.ts';
import type { Tour } from '../domain/types.ts';
import { usdOf } from '../liquidation/rates.ts';
import {
  balanceMessage,
  FUND_SHORT,
  type ExportPlan,
  type ItfExpense,
} from '../liquidation/settlement.ts';
import { buildItfWorkbook, type CoachInfo, type ItfWorkbook } from './itf.ts';
import { writeZip, type ZipInput } from './zip.ts';

export const baseName = (t: Pick<Tour, 'name' | 'period'>): string =>
  `Liquidacion_${asciiName(t.name) || 'Gira'}${t.period ? `_${asciiName(t.period)}` : ''}`;

/** Carpeta de un día (AAAA-MM-DD) o «Sin_fecha» si el gasto no tiene una fecha válida. */
export const dayFolder = (date: string): string =>
  /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : 'Sin_fecha';

/**
 * Ruta de cada comprobante dentro de Comprobantes/: una carpeta por día y el archivo con la
 * fecha delante del número de recibo (columna C), p. ej. `2026-11-14/2026-11-14_7.jpg`.
 * Los repetidos llevan _2, _3…
 */
export function receiptNames(
  exps: readonly ItfExpense[],
  typeOf: (fileId: string) => string | undefined,
  extOf: (type: string) => string,
): { e: ItfExpense; fileId: string; name: string }[] {
  const used = new Set<string>();
  const out: { e: ItfExpense; fileId: string; name: string }[] = [];
  for (const e of exps) {
    const day = dayFolder(e.date);
    const base = `${day}/${day === 'Sin_fecha' ? '' : `${day}_`}${safeFileName(e.receipt)}`;
    e.fileIds.forEach((fileId, j) => {
      const type = typeOf(fileId);
      if (!type) return;
      const ext = extOf(type);
      let k = j ? j + 1 : 1;
      let name = k > 1 ? `${base}_${k}.${ext}` : `${base}.${ext}`;
      while (used.has(name.toLowerCase())) name = `${base}_${++k}.${ext}`;
      used.add(name.toLowerCase());
      out.push({ e, fileId, name });
    });
  }
  return out;
}

/** Marca de orden de bytes: Excel abre el CSV en UTF-8. */
const BOM = String.fromCharCode(0xfeff);

const q = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`;

/** Detalle de fondos (con BOM para que Excel lo abra en UTF-8). */
export function fundsCsv(P: ExportPlan): string {
  const L = [
    [
      'Formulario', 'Fila Excel', 'Tipo', 'Fecha', 'Fuente / referencia', 'Moneda', 'Monto original',
      'Tipo ingresado', 'Forma del tipo', 'USD por 1 unidad', 'Equivalente USD', 'Consolidado en USD',
    ].map(q).join(','),
  ]; // prettier-ignore
  for (const f of P.forms) {
    if (f.carry)
      L.push(
        [
          f.idx,
          89,
          `Balance B/F (traído del formulario ${f.carry.from})`,
          '',
          '',
          'USD',
          f.carry.usd,
          1,
          '',
          1,
          f.carry.usd,
          'Sí',
        ]
          .map(q)
          .join(','),
      );
    for (const d of f.plan.detail) {
      const m = d.m;
      L.push(
        [
          f.idx, d.row, FUND_SHORT[m.kind], m.date, m.source, m.currency, m.amount, m.rate.input,
          m.currency === 'USD' ? 'USD (tipo 1)' : m.rate.mode === 'localPerUsd' ? 'moneda local por 1 USD' : 'USD por 1 unidad',
          m.rate.usdPerUnit, usdOf(m.amount, m.rate), d.consolidated ? 'Sí' : 'No',
        ].map(q).join(','),
      ); // prettier-ignore
    }
  }
  const T = P.totals;
  L.push('');
  for (const [k, v] of [
    ['Saldo anterior USD', T.prev],
    ['Anticipos ITF USD', T.itf],
    ['Anticipos otras fuentes USD', T.other],
    ['Gastos USD', T.exp],
    ['Devoluciones USD', T.returned],
    ['Saldo final USD', T.final],
  ] as const)
    L.push(`${q(k)},${v}`);
  return BOM + `${L.join('\r\n')}`;
}

export function readme(
  t: Pick<Tour, 'name' | 'coach' | 'period' | 'claimNo'>,
  P: ExportPlan,
  files: { name: string; wb: ItfWorkbook }[],
  receipts: { e: ItfExpense; name: string }[],
  now = new Date(),
): string {
  const T = P.totals;
  const L = [
    `LIQUIDACIÓN DE GIRA: ${t.name}`,
    `Entrenador: ${t.coach}`,
    `Período: ${t.period}`,
    `Reclamación: ${t.claimNo}`,
    `Generado: ${now.toLocaleString('es')}`,
    '',
    'Archivos Excel:',
    ...files.map(
      (f) =>
        `  ${f.name}  (gastos ${fmtAmount(f.wb.expTotal)} USD, saldo C/F ${fmtAmount(f.wb.balance)} USD)`,
    ),
    '',
    'Resumen en USD:',
    `  Saldo anterior: ${fmtAmount(T.prev)}`,
    `  Anticipos ITF: ${fmtAmount(T.itf)}`,
    `  Anticipos otras fuentes: ${fmtAmount(T.other)}`,
    `  Gastos: ${fmtAmount(T.exp)}`,
    `  Devoluciones: ${fmtAmount(T.returned)}`,
    `  Saldo final: ${fmtAmount(T.final)}`,
    `  ${balanceMessage(T.final).text}`,
    '',
    'Comprobantes (carpeta Comprobantes/, una subcarpeta por día; cada archivo lleva la fecha',
    'y el número de recibo de la columna C):',
    ...receipts.map((x) => `  ${x.e.receipt} -> ${x.name}`),
  ];
  if (P.missingFiles.length)
    L.push('', `Comprobantes pendientes: ${P.missingFiles.map((e) => e.receipt).join(', ')}`);
  const notes = P.forms.flatMap((f) => f.plan.notes);
  if (notes.length) L.push('', 'Consolidaciones:', ...notes.map((n) => `  ${n}`));
  L.push(
    '',
    'Nota: en cada fila con moneda distinta de USD la columna M (FX RATE TO $) contiene el tipo aplicado a ese',
    'movimiento (USD por 1 unidad), escrito como valor fijo. La columna N y los totales conservan las fórmulas originales.',
  );
  return L.join('\r\n');
}

export interface ItfOutput {
  /** Archivo listo para descargar. */
  name: string;
  bytes: Uint8Array;
  mime: string;
  balance: number;
  forms: number;
}

/**
 * Genera los formularios del plan y, según `zip`, el paquete completo
 * (Excel, comprobantes, Detalle_fondos.csv y LEEME.txt).
 * Lanza un error si el saldo del Excel no coincide con el del sistema.
 */
export async function buildItfOutput(
  template: Uint8Array,
  tour: Tour,
  P: ExportPlan,
  opts: {
    zip: boolean;
    coaches?: readonly CoachInfo[];
    getFile?: (id: string) => Promise<{ type: string; data: ArrayBuffer } | undefined>;
    typeOf?: (id: string) => string | undefined;
    extOf?: (type: string) => string;
  },
): Promise<ItfOutput> {
  const multi = P.forms.length > 1;
  const files = P.forms.map((f) => ({
    name: `${baseName(tour)}${multi ? `_F${f.idx}de${P.forms.length}` : ''}.xlsx`,
    wb: buildItfWorkbook(template, tour, f.exps, f.funds, f.carry, opts.coaches ?? []),
  }));
  const last = files.at(-1);
  if (!last) throw new Error('No hay datos para exportar.');
  if (Math.abs(last.wb.balance - P.totals.final) >= 0.005)
    throw new Error(
      `El saldo calculado para el Excel (${fmtAmount(last.wb.balance)}) no coincide con el sistema (${fmtAmount(P.totals.final)}).`,
    );
  const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  if (!opts.zip && !multi)
    return {
      name: last.name,
      bytes: last.wb.bytes,
      mime: XLSX,
      balance: last.wb.balance,
      forms: 1,
    };

  const ents: ZipInput[] = files.map((f) => ({ name: f.name, data: f.wb.bytes }));
  if (opts.zip) {
    const recs = opts.typeOf && opts.extOf ? receiptNames(P.exps, opts.typeOf, opts.extOf) : [];
    for (const r of recs) {
      const f = await opts.getFile?.(r.fileId);
      if (f)
        ents.push({ name: `Comprobantes/${r.name}`, data: new Uint8Array(f.data), store: true });
    }
    if (P.funds.length || multi)
      ents.push({ name: 'Detalle_fondos.csv', data: new TextEncoder().encode(fundsCsv(P)) });
    ents.push({ name: 'LEEME.txt', data: new TextEncoder().encode(readme(tour, P, files, recs)) });
  }
  return {
    name: `${baseName(tour)}${opts.zip ? '_paquete' : '_formularios'}.zip`,
    bytes: writeZip(ents),
    mime: 'application/zip',
    balance: last.wb.balance,
    forms: files.length,
  };
}
