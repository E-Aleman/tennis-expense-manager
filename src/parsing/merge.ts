import type { Confidence } from '../domain/types.ts';
import type { ParsedReceipt } from './receipt.ts';

const RANK: Record<Confidence, number> = { high: 2, low: 1, none: 0 };

/**
 * Une dos lecturas de la misma foto (umbral adaptativo y gris):
 * suma los puntajes de los totales coincidentes y completa los datos que falten en la primera.
 */
export function mergeReads(a: ParsedReceipt, b: ParsedReceipt): ParsedReceipt {
  const r: ParsedReceipt = { ...a, conf: { ...a.conf } };

  if (b.time && b.timeSure && !a.timeSure) {
    r.time = b.time;
    r.timeSure = true;
    if (a.byTime || !a.cat) {
      r.cat = b.cat;
      r.hint = b.hint;
      r.byTime = b.byTime;
      r.concept = b.concept;
    }
  }
  r.date ??= b.date;
  r.time ??= b.time;
  r.currency ??= b.currency;
  r.country ??= b.country;
  if (!r.merchant) r.merchant = b.merchant;
  if (!r.invoice) r.invoice = b.invoice;
  if (!r.cat && b.cat) {
    r.cat = b.cat;
    r.concept = b.concept;
    r.byTime = b.byTime;
  }
  if (!r.hint) r.hint = b.hint;
  if (!r.payMethod) r.payMethod = b.payMethod;
  if (!r.items) r.items = b.items;
  r.subtotal ??= b.subtotal;
  r.tax ??= b.tax;
  r.tip ??= b.tip;
  r.discount ??= b.discount;
  if (!r.printedRate) r.printedRate = b.printedRate;
  for (const [k, v] of Object.entries(b.conf) as [keyof typeof b.conf, Confidence][])
    if (RANK[v] > RANK[r.conf[k] ?? 'none']) r.conf[k] = v;
  if (r.cat) r.hint = '';

  // Totales: un monto que aparece en ambas lecturas gana 2 puntos extra.
  const near = (x: number, y: number) => Math.abs(x - y) <= Math.max(0.011, y * 0.0002);
  const computed = new Set([...a.computed, ...b.computed]);
  const sc = new Map<number, number>();
  for (const src of [a.scores, b.scores])
    for (const [v, s] of src) {
      const k = [...sc.keys()].find((z) => near(z, v));
      if (k === undefined) {
        sc.set(v, s);
        continue;
      }
      const tot = (sc.get(k) ?? 0) + s + 2;
      if (computed.has(k) && !computed.has(v)) {
        sc.delete(k);
        sc.set(v, tot);
      } else sc.set(k, tot);
    }
  const ranked = [...sc.entries()].sort((x, y) => y[1] - x[1] || y[0] - x[0]);
  r.scores = ranked;
  r.computed = [...computed];
  r.candidates = ranked
    .filter((x) => x[1] > 0)
    .slice(0, 4)
    .map((x) => x[0]);
  const top = ranked[0];
  if (top && top[1] > 0) {
    r.total = top[0];
    const s1 = top[1];
    const s2 = ranked[1]?.[1] ?? -99;
    r.conf.amount = s1 >= 9 || (s1 >= 6 && s1 - s2 >= 4) ? 'high' : 'low';
  }
  return r;
}
