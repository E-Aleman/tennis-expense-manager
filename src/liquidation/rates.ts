import { isNum, parseNum } from '../domain/money.ts';
import type { AppliedRate, RateEntry } from '../domain/types.ts';

export const USD_RATE: AppliedRate = { usdPerUnit: 1, mode: 'localPerUsd', input: 1 };

/**
 * Tipo de cambio a partir de lo que escribe el usuario:
 * - «localPerUsd»: unidades de moneda local por 1 USD (p. ej. 510 colones = 1 USD).
 * - «usdPerLocal»: USD por 1 unidad de moneda local (p. ej. 0.00196).
 * Devuelve null si no es un número mayor que 0.
 */
export function rateFromInput(
  text: string | number,
  mode: AppliedRate['mode'],
): AppliedRate | null {
  const v = typeof text === 'number' ? text : parseNum(text);
  if (!isNum(v) || v <= 0) return null;
  return { usdPerUnit: mode === 'localPerUsd' ? 1 / v : v, mode, input: v };
}

/** El mismo tipo expresado en el otro modo (para mostrar ambos). */
export const localPerUsd = (r: Pick<AppliedRate, 'usdPerUnit'>): number => 1 / r.usdPerUnit;

export const usdOf = (amount: number, r: Pick<AppliedRate, 'usdPerUnit'> | null): number =>
  r && isNum(amount) && isNum(r.usdPerUnit) ? amount * r.usdPerUnit : 0;

/** Tipo sugerido de la tabla: el último con fecha ≤ a la del movimiento; si no hay, el más antiguo. */
export function suggestRate(
  currency: string | null,
  date: string | null,
  table: readonly RateEntry[],
): RateEntry | null {
  if (!currency || currency === 'USD') return null;
  const list = table
    .filter((r) => r.currency === currency)
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt));
  if (!list.length) return null;
  let best: RateEntry | null = null;
  for (const r of list) if (!date || r.date <= date) best = r;
  return best ?? list[0] ?? null;
}

export interface RateOption {
  key: 'tabla' | 'impreso' | 'actual';
  label: string;
  rate: AppliedRate;
  /** USD que resultarían para el monto. */
  usd: number;
}

/**
 * Opciones de tipo de cambio para un gasto, la más favorable para el entrenador primero
 * (en un gasto, la que da MÁS USD; en un anticipo recibido, la que da MENOS).
 */
export function rateOptions(
  p: {
    currency: string | null;
    date: string | null;
    amount: number | null;
    printedRate?: number;
    current?: AppliedRate | null;
  },
  table: readonly RateEntry[],
  favor: 'high' | 'low' = 'high',
): RateOption[] {
  if (!p.currency) return [];
  const amount = p.amount ?? 0;
  if (p.currency === 'USD')
    return [{ key: 'tabla', label: 'USD (tipo 1)', rate: USD_RATE, usd: amount }];
  const out: RateOption[] = [];
  const t = suggestRate(p.currency, p.date, table);
  if (t)
    out.push({
      key: 'tabla',
      label: `Tabla (${t.date})`,
      rate: { usdPerUnit: t.usdPerUnit, mode: t.mode, input: t.input },
      usd: amount * t.usdPerUnit,
    });
  if (p.printedRate && p.printedRate > 1) {
    const r = rateFromInput(p.printedRate, 'localPerUsd');
    if (r)
      out.push({
        key: 'impreso',
        label: 'Impreso en la factura',
        rate: r,
        usd: amount * r.usdPerUnit,
      });
  }
  const cur = p.current;
  if (cur && !out.some((o) => Math.abs(o.rate.usdPerUnit - cur.usdPerUnit) < 1e-12))
    out.push({ key: 'actual', label: 'Aplicado ahora', rate: cur, usd: amount * cur.usdPerUnit });
  return out.sort((a, b) => (favor === 'high' ? b.usd - a.usd : a.usd - b.usd));
}

/**
 * Diferencia cambiaria: al cambiar `usd` dólares se recibieron `local` unidades.
 * Pérdida en USD frente al tipo de referencia (moneda local por 1 USD).
 */
export function exchangeLoss(usd: number, local: number, refLocalPerUsd: number) {
  if (!(usd > 0 && local > 0 && refLocalPerUsd > 0)) return null;
  const bank = local / usd;
  const loss = usd - local / refLocalPerUsd;
  return { bank, loss: Math.round(loss * 100) / 100, atRef: usd * refLocalPerUsd };
}
