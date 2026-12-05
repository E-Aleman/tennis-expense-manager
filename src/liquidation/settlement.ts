import { fmtAmount, fmtRate, isNum } from '../domain/money.ts';
import { fmtDate } from '../domain/text.ts';
import type { AppliedRate, Fund, FundKind, Invoice } from '../domain/types.ts';
import { usdOf } from './rates.ts';

export const MAX_ROWS = 78;
export const FIRST_ROW = 8;

export const FUND_LABEL: Record<FundKind, string> = {
  prev: 'Saldo anterior',
  itf: 'Anticipo recibido de la ITF',
  other: 'Anticipo de otras fuentes',
  returned: 'Dinero devuelto',
};
export const FUND_SHORT: Record<FundKind, string> = {
  prev: 'Saldo anterior',
  itf: 'Anticipo ITF',
  other: 'Anticipo otra fuente',
  returned: 'Devolución',
};

/** Gasto tal como va al formulario ITF (todo validado y con tipo de cambio congelado). */
export interface ItfExpense {
  id: string;
  date: string;
  receipt: string;
  /** ISO3 */
  country: string;
  concept: string;
  /** ISO 4217 */
  currency: string;
  amount: number;
  rate: AppliedRate;
  detail: string;
  fileIds: string[];
}

/** Lo que falta para que una factura pueda ir a la liquidación. */
export function missingForItf(e: Invoice): string[] {
  return [
    !e.issueDate && 'fecha',
    !e.receipt.trim() && 'nº de recibo',
    !e.country && 'país',
    !e.concept && 'concepto',
    !(isNum(e.total) && e.total !== 0) && 'monto',
    !e.currency && 'moneda',
    !(e.rate && e.rate.usdPerUnit > 0) && 'tipo de cambio',
  ].filter((x): x is string => !!x);
}

export function toItf(e: Invoice): ItfExpense | null {
  if (missingForItf(e).length || !e.rate) return null;
  return {
    id: e.id,
    date: e.issueDate ?? '',
    receipt: e.receipt.trim(),
    country: e.country ?? '',
    concept: e.concept.slice(0, 17),
    currency: e.currency ?? '',
    amount: e.total ?? 0,
    rate: e.rate,
    detail: e.detail,
    fileIds: e.fileIds,
  };
}

export interface Totals {
  prev: number;
  itf: number;
  other: number;
  returned: number;
  /** Anticipos = ITF + otras fuentes. */
  adv: number;
  exp: number;
  /** Saldo final = anterior + anticipos − gastos − devoluciones. */
  final: number;
}

export function totals(exps: readonly ItfExpense[], funds: readonly Fund[]): Totals {
  const t = { prev: 0, itf: 0, other: 0, returned: 0, exp: 0 };
  for (const f of funds) t[f.kind] += usdOf(f.amount, f.rate);
  for (const e of exps) t.exp += usdOf(e.amount, e.rate);
  const adv = t.itf + t.other;
  return { ...t, adv, final: t.prev + adv - t.exp - t.returned };
}

export function balanceMessage(v: number): { kind: 'zero' | 'owe' | 'refund'; text: string } {
  if (Math.abs(v) < 0.005)
    return {
      kind: 'zero',
      text: 'Saldo en cero: no hay dinero por devolver ni reembolso pendiente.',
    };
  if (v > 0)
    return {
      kind: 'owe',
      text: `Queda dinero por devolver: debes ${fmtAmount(v)} USD a la ITF (o se arrastra como saldo a la próxima liquidación).`,
    };
  return {
    kind: 'refund',
    text: `Corresponde un reembolso al entrenador: la ITF te debe ${fmtAmount(-v)} USD.`,
  };
}

/* ---------------- Fondos en las filas 89–96 ---------------- */

export interface FundRowSpec {
  currency: string;
  amount: number;
  usdPerUnit: number;
  /** Varios movimientos sumados en USD. */
  consolidated: boolean;
  carry?: boolean;
}

export interface Carry {
  /** Formulario de origen (1, 2…). */
  from: number;
  usd: number;
}

export interface FundPlan {
  rows: Partial<Record<number, FundRowSpec>>;
  notes: string[];
  detail: { row: number; m: Fund; consolidated: boolean }[];
}

/**
 * Distribuye los fondos en las filas del formulario:
 * 89 saldo anterior (o Balance B/F), 90 anticipos ITF, 91–95 otras fuentes, 96 devoluciones.
 * Si varios movimientos caen en una fila, se consolidan en USD (el detalle va al CSV).
 */
export function planFunds(funds: readonly Fund[], carry: Carry | null): FundPlan {
  const rows: FundPlan['rows'] = {};
  const notes: string[] = [];
  const detail: FundPlan['detail'] = [];
  const group = (row: number, list: readonly Fund[], label: string) => {
    if (!list.length) return;
    let spec: FundRowSpec;
    const first = list[0];
    if (list.length === 1 && first)
      spec = {
        currency: first.currency,
        amount: first.amount,
        usdPerUnit: first.rate.usdPerUnit,
        consolidated: false,
      };
    else {
      const usd = list.reduce((s, m) => s + usdOf(m.amount, m.rate), 0);
      spec = { currency: 'USD', amount: usd, usdPerUnit: 1, consolidated: true };
      notes.push(
        `Fila ${row} (${label}): ${list.length} movimientos consolidados en ${fmtAmount(usd)} USD. El detalle completo va en Detalle_fondos.csv.`,
      );
    }
    rows[row] = spec;
    for (const m of list) detail.push({ row, m, consolidated: spec.consolidated });
  };
  const by = (k: FundKind) => funds.filter((f) => f.kind === k);
  if (carry) {
    rows[89] = {
      currency: 'USD',
      amount: carry.usd,
      usdPerUnit: 1,
      consolidated: true,
      carry: true,
    };
    notes.push(
      `Fila 89 (Balance B/F): saldo traído del formulario ${carry.from} (${fmtAmount(carry.usd)} USD).`,
    );
  } else group(89, by('prev'), 'Saldo anterior');
  group(90, by('itf'), 'Anticipos ITF');
  const oth = by('other');
  if (oth.length <= 5) oth.forEach((m, i) => group(91 + i, [m], 'Anticipos de otras fuentes'));
  else {
    oth.slice(0, 4).forEach((m, i) => group(91 + i, [m], 'Anticipos de otras fuentes'));
    group(95, oth.slice(4), 'Anticipos de otras fuentes');
  }
  group(96, by('returned'), 'Efectivo devuelto');
  return { rows, notes, detail };
}

/** Texto de la celda B90 con el detalle de los anticipos (en inglés, como el formulario). */
export function b90Text(funds: readonly Fund[], carry: Carry | null): string {
  const lines: string[] = [];
  if (carry) lines.push(`Balance B/F from form ${carry.from}: ${fmtAmount(carry.usd)} USD`);
  for (const f of funds.filter((x) => x.kind === 'itf' || x.kind === 'other'))
    lines.push(
      `${f.kind === 'itf' ? 'ITF' : 'Other'} ${fmtDate(f.date)}${f.source ? ` - ${f.source}` : ''}: ${fmtAmount(f.amount)} ${f.currency}` +
        (f.currency !== 'USD'
          ? ` (1 USD = ${fmtRate(1 / f.rate.usdPerUnit)} ${f.currency}) = ${fmtAmount(usdOf(f.amount, f.rate))} USD`
          : ''),
    );
  if (lines.length > 10) {
    const n = lines.length - 9;
    lines.splice(9);
    lines.push(`... +${n} more (see Detalle_fondos.csv)`);
  }
  return lines.join('\n');
}

/** Valor de la columna N de cada fila de fondos (lo que calculará Excel). */
export const fundRowUsd = (plan: FundPlan, row: number): number => {
  const r = plan.rows[row];
  return r ? r.amount * r.usdPerUnit : 0;
};

/** Saldo C/F (celda N100): N89 − N86 + N90 − N96 + N91…N95. */
export function balanceCF(plan: FundPlan, expUsd: number): number {
  const n = (r: number) => fundRowUsd(plan, r);
  return n(89) - expUsd + n(90) - n(96) + n(91) + n(92) + n(93) + n(94) + n(95);
}

/* ---------------- Plan de exportación (uno o varios formularios) ---------------- */

export interface FormPlan {
  idx: number;
  exps: ItfExpense[];
  funds: Fund[];
  carry: Carry | null;
  plan: FundPlan;
  expUsd: number;
  balance: number;
}

export interface ExportPlan {
  exps: ItfExpense[];
  funds: Fund[];
  forms: FormPlan[];
  totals: Totals;
  /** Hay más de 78 gastos y no se pidió dividir: la exportación se detiene. */
  over: boolean;
  /** Facturas del rango que todavía no se pueden incluir (con lo que les falta). */
  incomplete: { invoice: Invoice; missing: string[] }[];
  /** Facturas del rango sin validar. */
  unvalidated: Invoice[];
  duplicateReceipts: string[];
  missingFiles: ItfExpense[];
}

export interface ExportOptions {
  from: string;
  to: string;
  /** Si hay más de 78 gastos, generar varios formularios encadenados. */
  multi: boolean;
}

const sortKey = (e: { date: string; receipt: string }) => `${e.date} ${e.receipt.padStart(8, '0')}`;

export function exportPlan(
  invoices: readonly Invoice[],
  fundsAll: readonly Fund[],
  opts: ExportOptions,
): ExportPlan {
  const inRange = (d: string | null) =>
    !!d && (!opts.from || d >= opts.from) && (!opts.to || d <= opts.to);
  const inv = invoices.filter(
    (e) => inRange(e.issueDate) || (!e.issueDate && !opts.from && !opts.to),
  );
  const unvalidated = inv.filter((e) => e.state !== 'validated');
  const incomplete = inv
    .filter((e) => e.state === 'validated')
    .map((invoice) => ({ invoice, missing: missingForItf(invoice) }))
    .filter((x) => x.missing.length > 0);
  const exps = inv
    .filter((e) => e.state === 'validated')
    .map(toItf)
    .filter((x): x is ItfExpense => !!x)
    .sort((a, b) => sortKey(a).localeCompare(sortKey(b)));
  const funds = fundsAll
    .filter((f) => inRange(f.date))
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));

  const chunks: { exps: ItfExpense[]; funds: Fund[] }[] = [];
  if (exps.length <= MAX_ROWS) chunks.push({ exps, funds });
  else if (opts.multi)
    for (let i = 0; i < exps.length; i += MAX_ROWS)
      chunks.push({ exps: exps.slice(i, i + MAX_ROWS), funds: i === 0 ? funds : [] });

  const forms: FormPlan[] = [];
  let carry: Carry | null = null;
  chunks.forEach((c, i) => {
    const plan = planFunds(c.funds, carry);
    const expUsd = c.exps.reduce((s, e) => s + usdOf(e.amount, e.rate), 0);
    const balance = balanceCF(plan, expUsd);
    forms.push({ idx: i + 1, exps: c.exps, funds: c.funds, carry, plan, expUsd, balance });
    carry = { from: i + 1, usd: balance };
  });

  const count = new Map<string, number>();
  for (const e of exps)
    count.set(e.receipt.toLowerCase(), (count.get(e.receipt.toLowerCase()) ?? 0) + 1);
  return {
    exps,
    funds,
    forms,
    totals: totals(exps, funds),
    over: exps.length > MAX_ROWS && !opts.multi,
    incomplete,
    unvalidated,
    duplicateReceipts: [
      ...new Set(
        exps.filter((e) => (count.get(e.receipt.toLowerCase()) ?? 0) > 1).map((e) => e.receipt),
      ),
    ],
    missingFiles: exps.filter((e) => !e.fileIds.length),
  };
}

/** La exportación solo procede si no se omite ni queda pendiente ningún gasto. */
export function canExport(p: ExportPlan): boolean {
  return (
    !p.over && !p.incomplete.length && !p.unvalidated.length && p.exps.length + p.funds.length > 0
  );
}
