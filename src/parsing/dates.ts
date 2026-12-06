import { inRange, isoDate, norm } from '../domain/text.ts';

export const MONTHS: Readonly<Record<string, number>> = {
  ene: 1,
  enero: 1,
  jan: 1,
  january: 1,
  feb: 2,
  febrero: 2,
  february: 2,
  mar: 3,
  marzo: 3,
  march: 3,
  abr: 4,
  abril: 4,
  apr: 4,
  april: 4,
  may: 5,
  mayo: 5,
  jun: 6,
  junio: 6,
  june: 6,
  jul: 7,
  julio: 7,
  july: 7,
  ago: 8,
  agosto: 8,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  set: 9,
  septiembre: 9,
  setiembre: 9,
  september: 9,
  oct: 10,
  octubre: 10,
  october: 10,
  nov: 11,
  noy: 11,
  n0v: 11,
  noviembre: 11,
  november: 11,
  dic: 12,
  diciembre: 12,
  dec: 12,
  december: 12,
};

export interface DateCandidate {
  date: string;
  /** 0 = en una línea con «fecha/date/emisión». */
  pri: 0 | 1;
  line: number;
  /** Más de 2 años de antigüedad: se acepta pero queda como dudosa. */
  old: boolean;
}

export interface DateOptions {
  /** Formato de EE. UU. (mm/dd) cuando el día y el mes son ambiguos. */
  usFormat: boolean;
  /** Año actual (inyectable para pruebas). */
  year: number;
  /** Fechas de la gira (ISO): resuelven dd/mm frente a mm/dd y ordenan primero lo que cae dentro. */
  range?: { start: string; end: string } | null;
}

export { inRange };

const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();

/** Fechas internacionales: AAAA-MM-DD, dd/mm/aa(aa), mm/dd (EE. UU.), «5 de marzo de 2026», «Mar 5, 26». */
export function findDates(lines: readonly string[], opt: DateOptions): DateCandidate[] {
  const out: DateCandidate[] = [];
  const valid = (y: number, m: number, d: number) =>
    y >= 2000 && y <= opt.year + 1 && m >= 1 && m <= 12 && d >= 1 && d <= daysIn(y, m);
  const push = (pri: 0 | 1, line: number, y: number, m: number, d: number) => {
    if (valid(y, m, d)) out.push({ date: isoDate(y, m, d), pri, line, old: y < opt.year - 2 });
  };
  const y4 = (y: number) => (y < 100 ? 2000 + y : y);

  lines.forEach((l, i) => {
    const pri: 0 | 1 = /fecha|date|emisi|emitid/i.test(l) ? 0 : 1;
    for (const m of l.matchAll(/\b(20\d\d)[-/.](\d{1,2})[-/.](\d{1,2})\b/g))
      push(pri, i, Number(m[1]), Number(m[2]), Number(m[3]));
    for (const m of l.matchAll(/\b(\d{1,2})[-/.](\d{1,2})[-/.](20\d\d|\d\d)\b/g)) {
      const a = Number(m[1]);
      const b = Number(m[2]);
      const y = y4(Number(m[3]));
      let d: number;
      let mo: number;
      if (a > 12) [d, mo] = [a, b];
      else if (b > 12) [mo, d] = [a, b];
      else {
        // Ambigua (ambos ≤ 12): manda la gira si solo una lectura cae dentro de ella.
        const dm = valid(y, b, a) && inRange(isoDate(y, b, a), opt.range);
        const md = valid(y, a, b) && inRange(isoDate(y, a, b), opt.range);
        if (md && !dm) [mo, d] = [a, b];
        else if (dm && !md) [d, mo] = [a, b];
        else if (opt.usFormat) [mo, d] = [a, b];
        else [d, mo] = [a, b];
      }
      push(pri, i, y, mo, d);
    }
    const ln = norm(l);
    for (const m of ln.matchAll(
      /\b(\d{1,2})\s*(?:de\s+)?([a-z0-9]{3,10})\.?,?\s*(?:de(?:l)?\s+)?(20\d\d)\b/g,
    )) {
      const mo = MONTHS[m[2] ?? ''];
      if (mo) push(pri, i, Number(m[3]), mo, Number(m[1]));
    }
    for (const m of ln.matchAll(/\b([a-z0-9]{3,10})\.?\s+(\d{1,2}),?\s+(20\d\d|\d\d)\b/g)) {
      const mo = MONTHS[m[1] ?? ''];
      if (mo) push(pri, i, y4(Number(m[3])), mo, Number(m[2]));
    }
  });
  const inR = (c: DateCandidate) => (inRange(c.date, opt.range) ? 0 : 1);
  return out.sort(
    (a, b) => inR(a) - inR(b) || a.pri - b.pri || Number(a.old) - Number(b.old) || a.line - b.line,
  );
}

export interface TimeRead {
  time: string;
  /** false = formato de 12 h sin AM/PM: hora ambigua. */
  sure: boolean;
}

/** Hora del ticket. Prefiere una hora segura (con AM/PM o de 24 h). */
export function findTime(lines: readonly string[]): TimeRead | null {
  const c: { H: number; M: string; sure: boolean; lead: boolean }[] = [];
  for (const l of lines) {
    for (const m of l.matchAll(
      /\b([01]?\d|2[0-3])([:.h])([0-5]\d)(?::[0-5]\d)?\s*(a\.?\s?m\.?|p\.?\s?m\.?)?(?![\d.,%])/gi,
    )) {
      if (m[2] !== ':' && !/hora|time|fecha|date/i.test(l)) continue;
      let H = Number(m[1]);
      const ap = (m[4] ?? '').toLowerCase().replace(/[^ap]/g, '');
      if (ap === 'p' && H < 12) H += 12;
      if (ap === 'a' && H === 12) H = 0;
      c.push({
        H,
        M: m[3] ?? '00',
        sure: !!ap || H >= 13 || H === 0,
        lead: /^0\d/.test(m[1] ?? ''),
      });
    }
    // «19/11/2026 - 12 14»: el OCR a veces pierde los dos puntos de la hora que sigue a la fecha.
    const sp = /\d[/.-]\d{2,4}\.?\s*-\s*([01]?\d|2[0-3])\s([0-5]\d)\b(?![\d.,:])/.exec(l);
    if (sp) {
      const H = Number(sp[1]);
      c.push({ H, M: sp[2] ?? '00', sure: H >= 13 || H === 0, lead: /^0\d/.test(sp[1] ?? '') });
    }
  }
  const x = c.find((t) => t.sure) ?? c[0];
  if (!x) return null;
  // 12:xx sin AM/PM es casi siempre mediodía (la medianoche se imprime 00:xx o 12:xx a. m.).
  return { time: `${String(x.H).padStart(2, '0')}:${x.M}`, sure: x.sure || x.lead || x.H === 12 };
}
