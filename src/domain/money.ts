/**
 * Interpreta un número escrito con formato latino o anglosajón:
 * «1.234,56», «1,234.56», «1 234,5», «12,5», «48.000» (miles), «-3.5».
 * Devuelve NaN si el texto no es un número.
 */
export function parseNum(input: unknown): number {
  if (typeof input === 'number') return input;
  let s = String(input ?? '')
    .trim()
    .replace(/[\s']/g, '');
  if (!s) return NaN;
  const lc = s.lastIndexOf(',');
  const ld = s.lastIndexOf('.');
  if (lc >= 0 && ld >= 0) {
    s = lc > ld ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (lc >= 0) {
    // «1,234» son miles; «0,002» no puede serlo (corrige el legacy, que lo leía como 2).
    s = /^-?[1-9]\d{0,2}(,\d{3})+$/.test(s) ? s.replace(/,/g, '') : s.replace(',', '.');
  }
  if (!/^-?\d*\.?\d+$/.test(s)) return NaN;
  return parseFloat(s);
}

export const round2 = (n: number): number => Math.round(n * 100) / 100;

export const isNum = (n: unknown): n is number => typeof n === 'number' && Number.isFinite(n);

const nf2 = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** 1,234.56 — siempre con dos decimales; «—» si no hay número. */
export const fmtAmount = (n: number | null | undefined): string => (isNum(n) ? nf2.format(n) : '—');

/** Tipo de cambio con las cifras significativas necesarias. */
export function fmtRate(n: number): string {
  if (!Number.isFinite(n)) return '—';
  const a = Math.abs(n);
  return new Intl.NumberFormat('en-US', {
    maximumSignificantDigits: a >= 1 ? 10 : 8,
    maximumFractionDigits: 10,
  }).format(n);
}
