import {
  buildConcept,
  type CatKey,
  type PayMethod,
  type TeamChoice,
} from '../domain/categories.ts';
import {
  COUNTRY_BY,
  COUNTRY_NAMES,
  countryOfCurrency,
  currencyOfCountry,
  isCurrency,
} from '../domain/geo.ts';
import { parseNum, round2 } from '../domain/money.ts';
import { norm } from '../domain/text.ts';
import type { ConfMap, Confidence } from '../domain/types.ts';
import { classifyText } from './classify.ts';
import { findDates, findTime, inRange } from './dates.ts';

export interface ParseContext {
  /** País predeterminado de la gira (ISO3). */
  country?: string | null;
  team?: TeamChoice;
  /** Fecha de referencia (para validar años). */
  now?: Date;
  /** Fechas de la gira (ISO), si se conocen. */
  tourStart?: string | null;
  tourEnd?: string | null;
}

export interface ParsedReceipt {
  date: string | null;
  time: string | null;
  timeSure: boolean;
  total: number | null;
  /** Montos candidatos al total, de más a menos probable. */
  candidates: number[];
  /** Puntaje de cada monto candidato. */
  scores: [number, number][];
  /** Totales calculados (no leídos) por verificación cruzada. */
  computed: number[];
  currency: string | null;
  /** La moneda se dedujo solo por contexto y es dudosa. */
  curDoubt: boolean;
  country: string | null;
  merchant: string;
  invoice: string;
  cat: CatKey | '';
  hint: '' | 'comida';
  byTime: boolean;
  concept: string;
  subtotal: number | null;
  tax: number | null;
  discount: number | null;
  tip: number | null;
  payMethod: PayMethod;
  items: string;
  /** Tipo de cambio impreso (moneda local por 1 USD), 0 si no hay. */
  printedRate: number;
  conf: ConfMap;
}

/** Monedas cuyos montos suelen tener miles sin decimales (48.000 = cuarenta y ocho mil). */
export const BIG = [
  'CRC',
  'COP',
  'CLP',
  'PYG',
  'ARS',
  'KRW',
  'JPY',
  'IDR',
  'VND',
  'HUF',
  'ISK',
  'UGX',
  'TZS',
];

const ID_LINE =
  /clave|consecutivo|c[eé]d|\bnit\b|\bruc\b|\brfc\b|tel[eé]?f|phone|\bauth|\bauto\b|\bref\b|\baid\b|cajer|\bcaja\b|trans\b|terminal|\bmesa\b|orden|serie|folio|\bfact\b|factura\s*(no|n[°º]|#)|invoice\s*#|\*{3,}|x{4,}|puntos|points|c[oó]digo|resoluci|autoriza|\bno\.\s*\d{6,}/i;

const RX = {
  strong:
    /total\s*a\s*pagar|neto\s*a\s*pagar|importe\s*total|monto\s*total|total\s*general|grand\s*total|gran\s*total|total\s*col[o0]nes|amount\s*due|balance\s*due|total\s*due|total\s*factura|total\s*comprobante|total\s*del\s*viaje|total\s*pagado/i,
  total: /\btotal[e€¢]?\b|\btota[il1]\b|\bt[o0]tal\b|\bimporte\b|\bmonto\b|^\W*venta\b/i,
  sub: /sub\s*-?\s*t[o0]tal|subtotal/i,
  tax: /\biva\b|i\.v\.a|impuesto|\btax\b|servicio|service|\bisv\b|\bigv\b/i,
  tip: /propina|\btip\b|gratuity/i,
  cash: /efectivo|\bcash\b/i,
  change: /\bcambio\b|vuelto|\bchange\b/i,
  rate: /tasa\s*de\s*cambio|tipo\s*de\s*cambio|exchange/i,
  pay: /tarjeta|\bcard\b|\bvisa\b|master|amex|pagado|amount\s*paid|\bpaid\b|cobr|\bcrc\s?\d/i,
  usd: /d[oó0]lar|\busd\b|\bus\$|total\s*en\s*\$/i,
  notTotal:
    /total\s*(de\s*)?(art|items?|unid|qty|cant|desc|ahorr|saving|puntos)|descuento|discount/i,
  disc: /descuento|discount/i,
};

const CODES = [
  'USD', 'EUR', 'GBP', 'CAD', 'MXN', 'GTQ', 'HNL', 'NIO', 'CRC', 'PAB', 'COP', 'VES', 'PEN', 'BOB',
  'CLP', 'ARS', 'UYU', 'PYG', 'BRL', 'DOP', 'HTG', 'JMD', 'TTD', 'BBD', 'BSD', 'XCD', 'BZD', 'CHF',
  'JPY', 'CNY', 'AUD', 'NZD', 'ZAR', 'KES', 'NGN', 'EGP', 'MAD', 'INR', 'SEK', 'NOK', 'DKK', 'PLN',
  'CZK', 'HUF', 'TRY', 'AED', 'THB', 'SGD', 'KRW', 'FJD',
]; // prettier-ignore

const CURRENCY_WORDS: readonly (readonly [RegExp, string])[] = [
  [/col[o0][nk](es)?\b/, 'CRC'],
  [/quetzal(es)?/, 'GTQ'],
  [/lempira/, 'HNL'],
  [/cordoba(s)?\b/, 'NIO'],
  [/balboa/, 'PAB'],
  [/\bsoles\b/, 'PEN'],
  [/bolivianos/, 'BOB'],
  [/guarani/, 'PYG'],
  [/\breais\b/, 'BRL'],
  [/\beuros?\b/, 'EUR'],
  [/\blibras?\b|pounds? sterling/, 'GBP'],
  [/dolares|dollars?\b/, 'USD'],
];

const RISKY_CODES = new Set(['TRY', 'BOB', 'PEN', 'NOK', 'CAD', 'AUD', 'ARS', 'DOP', 'TTD']);

const DOLLAR_LOCAL = [
  'MXN', 'COP', 'CLP', 'ARS', 'UYU', 'DOP', 'CAD', 'AUD', 'NZD', 'JMD', 'TTD', 'BBD', 'BSD', 'XCD',
  'BZD', 'SGD', 'HKD', 'FJD',
]; // prettier-ignore

const US_ADDR =
  /\b(AL|AK|AZ|AR|CA|CO|CT|DE|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY|DC)\s+\d{5}(-\d{4})?\b/;

interface Num {
  raw: string;
  v: number;
  /** Interpretación alternativa poco probable (p. ej. 48.000 como 48). */
  weak?: boolean;
  /** Tiene dos decimales. */
  dec?: boolean;
}

/** Quita de la línea fechas, horas, porcentajes, cantidades y unidades antes de buscar montos. */
const cleanLine = (l: string) =>
  l
    .replace(/\b\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\b/g, ' ')
    .replace(/\b\d{1,2}:\d{2}(:\d{2})?\b/g, ' ')
    .replace(/\d+(?:[.,]\d+)?\s*%/g, ' ')
    .replace(/\bx\s*\d+\b/gi, ' ')
    .replace(/\b\d+\s*(ml|kg|gr?|lt?|oz|km|min)\b/gi, ' ');

function numbersIn(l: string, bigCurrency: boolean): Num[] {
  const out: Num[] = [];
  for (const m of cleanLine(l).matchAll(
    /\d{1,3}(?:[.,]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?/g,
  )) {
    const raw = m[0];
    const v = parseNum(raw);
    if (!Number.isFinite(v) || v <= 0 || raw.replace(/\D/g, '').length > 9 || /^0\d/.test(raw))
      continue;
    if (/^\d{1,3}(\.\d{3})+$/.test(raw)) {
      const alt = Number(raw.replace(/\./g, ''));
      out.push(
        ...(bigCurrency
          ? [
              { raw, v: alt },
              { raw, v, weak: true },
            ]
          : [
              { raw, v },
              { raw, v: alt, weak: true },
            ]),
      );
      continue;
    }
    out.push({ raw, v, dec: /[.,]\d{2}$/.test(raw) });
  }
  return out;
}

interface TotalRead {
  total: number | null;
  conf: Confidence;
  candidates: number[];
  scores: [number, number][];
  computed: number[];
  subtotal: number | null;
  tax: number | null;
  discount: number | null;
  tip: number | null;
  cash: number | null;
}

/**
 * Elige el total por puntaje con verificación cruzada:
 * subtotal + impuestos − descuentos, efectivo − vuelto, cobro a tarjeta, total + propina.
 * Un «Total dólares» de referencia no compite con el total en moneda local.
 */
function readTotal(lines: readonly string[], ctxCode: string): TotalRead {
  const big = BIG.includes(ctxCode);
  const nums = (l: string) => numbersIn(l, big);
  /** Todas las lecturas (principal y alternativa) del último número de la línea. */
  const lastGroup = (ns: Num[]): Num[] => {
    const raw = ns.at(-1)?.raw;
    return raw === undefined ? [] : ns.slice(ns.findIndex((x) => x.raw === raw));
  };
  // Corrige el legacy: con monedas «grandes» tomaba la lectura alternativa (8.487) y no la principal (8487).
  const lastNum = (l: string, i: number): Num | null => {
    let ns = nums(l);
    const next = lines[i + 1];
    // El monto puede venir en la línea siguiente, pero solo si parece un monto (no un «7» suelto).
    if (!ns.length && next && !/[a-z]{3}/i.test(next))
      ns = nums(next).filter((x) => x.dec || /[.,]\d{3}/.test(x.raw) || x.raw.length >= 3);
    const g = lastGroup(ns);
    return g.find((x) => !x.weak) ?? g[0] ?? null;
  };

  const F = {
    sub: null as number | null,
    disc: null as number | null,
    taxes: [] as number[],
    tips: [] as number[],
    cash: null as number | null,
    change: null as number | null,
    pays: [] as number[],
    totals: [] as { v: number; weak: boolean; strong: boolean; usd: boolean; pay: boolean }[],
  };

  lines.forEach((l, i) => {
    if (ID_LINE.test(l) && !RX.total.test(l)) return;
    const n = lastNum(l, i);
    if (!n || RX.rate.test(l)) return;
    if (RX.sub.test(l)) {
      F.sub ??= n.v;
      return;
    }
    if (RX.disc.test(l) && !RX.strong.test(l)) {
      F.disc = (F.disc ?? 0) + n.v;
      return;
    }
    if (RX.notTotal.test(l)) return;
    if (RX.tip.test(l)) {
      F.tips.push(n.v);
      return;
    }
    if (RX.cash.test(l) && !RX.total.test(l)) {
      F.cash = n.v;
      return;
    }
    if (RX.change.test(l)) {
      F.change = n.v;
      return;
    }
    const isTotal = RX.strong.test(l) || RX.total.test(l);
    if ((RX.tax.test(l) || /(^|\s)\d{1,2}(?:[.,]\d+)?\s*%/.test(l)) && !isTotal) {
      F.taxes.push(n.v);
      return;
    }
    if (isTotal) {
      const own = lastGroup(nums(l));
      const pick = own.length ? own : [n];
      for (const x of pick)
        F.totals.push({
          v: x.v,
          weak: !!x.weak,
          strong: RX.strong.test(l),
          usd: RX.usd.test(l) && !!ctxCode && ctxCode !== 'USD',
          pay: RX.pay.test(l),
        });
      return;
    }
    if (RX.pay.test(l))
      nums(l)
        .filter((x) => x.dec || /crc|₡|\$|usd|q\s?\d/i.test(l))
        .forEach((x) => F.pays.push(x.v));
  });

  const C = new Map<number, number>();
  const computed: number[] = [];
  const same = (a: number, b: number) => Math.abs(a - b) <= Math.max(0.011, Math.abs(b) * 0.0002);
  const near = (a: number, b: number) => Math.abs(a - b) <= Math.max(0.011, Math.abs(b) * 0.004);
  const add = (v0: number, s: number) => {
    const v = round2(v0);
    if (!(v > 0)) return;
    for (const k of C.keys())
      if (same(k, v)) {
        C.set(k, (C.get(k) ?? 0) + s);
        return;
      }
    C.set(v, s);
  };
  /** Refuerza un total leído; si ninguno coincide, el valor calculado entra con poco peso. */
  const verify = (v: number, s: number) => {
    const tight = (a: number, b: number) => Math.abs(a - b) <= Math.max(0.06, b * 0.0012);
    const k = [...C.keys()].find((z) => tight(z, v));
    if (k != null) C.set(k, (C.get(k) ?? 0) + s);
    else {
      add(v, 2);
      computed.push(round2(v));
    }
  };

  const onlyUsd = F.totals.length > 0 && F.totals.every((t) => t.usd);
  for (const t of F.totals)
    add(t.v, t.usd && !onlyUsd ? -8 : (t.strong ? 6 : 4) - (t.weak ? 2 : 0) + (t.pay ? 1 : 0));
  for (const p of F.pays) add(p, 3);
  const taxSum = F.taxes.reduce((a, b) => a + b, 0);
  if (F.sub && F.taxes.length) verify(F.sub + taxSum - (F.disc ?? 0), 5);
  if (F.cash && F.change != null && F.cash > F.change) verify(F.cash - F.change, 5);
  // Impuesto incluido: un subtotal igual al total lo confirma.
  if (F.sub && !F.taxes.length && F.totals.some((t) => !t.usd && same(t.v, F.sub ?? 0)))
    add(F.sub, 2);
  const tip = F.tips.find((t) => t > 0) ?? null;
  if (tip)
    for (const t of F.totals.filter((x) => !x.usd))
      if (F.pays.some((p) => near(p, t.v + tip)) || F.totals.some((x) => near(x.v, t.v + tip)))
        add(t.v + tip, 7);
  // El total suele repetirse (total, cobro a tarjeta, comprobante): cada repetición suma.
  if (C.size > 1) {
    const seen = new Map<number, number>();
    for (const l of lines) {
      if (ID_LINE.test(l) && !RX.total.test(l)) continue;
      if (RX.usd.test(l) && ctxCode !== 'USD') continue;
      for (const x of nums(l))
        if (!x.weak && (x.dec || /[.,]\d{3}/.test(x.raw)))
          for (const k of C.keys()) if (same(k, x.v)) seen.set(k, (seen.get(k) ?? 0) + 1);
    }
    for (const [k, n] of seen) if (n > 1) C.set(k, (C.get(k) ?? 0) + Math.min(3, n - 1));
  }
  if (!C.size) {
    const all = lines
      .filter(
        (l) => !ID_LINE.test(l) && !RX.rate.test(l) && !RX.change.test(l) && !RX.notTotal.test(l),
      )
      .flatMap((l) =>
        nums(l)
          .filter((x) => x.dec && !x.weak)
          .map((x) => x.v),
      );
    all.forEach((v) => add(v, 1));
    if (all.length) add(Math.max(...all), 1);
  }

  // En monedas de montos grandes, «2,70» suele ser «2,700» con el último cero perdido por el OCR:
  // si ambas lecturas aparecen, se suman a la grande.
  if (big)
    for (const [k, s] of [...C]) {
      if (k >= 1000 || !C.has(k)) continue;
      const m = [...C.keys()].find((z) => z !== k && same(z, k * 1000));
      if (m != null) {
        C.set(m, (C.get(m) ?? 0) + Math.max(0, s));
        C.delete(k);
      }
    }

  const ranked = [...C.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0]);
  const top = ranked[0];
  let total: number | null = null;
  let conf: Confidence = 'none';
  if (top && top[1] > 0) {
    total = top[0];
    const s1 = top[1];
    const s2 = ranked[1]?.[1] ?? -99;
    conf = s1 >= 9 || (s1 >= 6 && s1 - s2 >= 4) ? 'high' : 'low';
  }
  return {
    total,
    conf,
    candidates: ranked
      .filter((r) => r[1] > 0)
      .slice(0, 4)
      .map((r) => r[0]),
    scores: ranked,
    computed,
    subtotal: F.sub,
    tax: F.taxes.length ? round2(taxSum) : null,
    discount: F.disc,
    tip,
    cash: F.cash,
  };
}

function readCurrency(T: string, low: string, ctxCode: string, total: number | null) {
  let code: string | null = null;
  // «CRC30,830.00» lleva el código pegado al monto. Los códigos que también son palabras o
  // confusiones frecuentes del OCR («TR#» → «TRY») solo cuentan junto a un monto o a «moneda».
  const codeHits = CODES.filter((c) =>
    RISKY_CODES.has(c)
      ? new RegExp(`\\b${c}\\s?\\d|\\d\\s?${c}\\b|moneda\\W{0,3}${c}\\b`, 'i').test(T)
      : new RegExp(`\\b${c}(?![A-Za-z])`).test(T),
  );
  if (codeHits.length)
    code = codeHits.includes(ctxCode)
      ? ctxCode
      : (codeHits.find((c) => c !== 'USD') ?? codeHits[0] ?? null);
  const usAddr = US_ADDR.test(T);
  if (!code && usAddr) code = 'USD';
  if (
    !code &&
    ctxCode &&
    ctxCode !== 'USD' &&
    /total\s*d[oó0]lares|tasa\s*de\s*cambio|tipo\s*de\s*cambio|total\s*col|total\s*en\s*\$/i.test(T)
  )
    code = ctxCode;
  if (!code) for (const [re, c] of CURRENCY_WORDS) if (re.test(low)) { code = c; break; } // prettier-ignore
  if (!code) {
    if (/₡/.test(T)) code = 'CRC';
    else if (/€/.test(T))
      code = ctxCode === 'CRC' ? 'CRC' : 'EUR'; // el OCR suele leer ₡ como €
    else if (/£/.test(T)) code = ctxCode && ctxCode !== 'GBP' ? ctxCode : 'GBP';
    else if (/\bQ\.?\s?\d/.test(T)) code = 'GTQ';
    else if (/\bL\.?\s?\d|\bLps?\.?\s?\d/.test(T)) code = 'HNL';
    else if (/C\$\s?\d/.test(T)) code = 'NIO';
    else if (/B\/\.?\s?\d/.test(T)) code = 'PAB';
    else if (/S\/\.?\s?\d/.test(T)) code = 'PEN';
    else if (/RD\$/.test(T)) code = 'DOP';
    else if (/R\$/.test(T)) code = 'BRL';
    else if (/\bBs\.?\s?\d/.test(T)) code = ctxCode === 'VES' ? 'VES' : 'BOB';
    else if (/\$/.test(T)) code = DOLLAR_LOCAL.includes(ctxCode) ? ctxCode : 'USD';
  }
  let fromCtx = false;
  if (!code && ctxCode) {
    code = ctxCode;
    fromCtx = true;
  }
  let curDoubt = false;
  // Un total pequeño con céntimos en una moneda de montos grandes casi siempre está en dólares.
  if (
    fromCtx &&
    code &&
    BIG.includes(code) &&
    total != null &&
    total < 300 &&
    Math.round(total) !== total
  ) {
    code = 'USD';
    curDoubt = true;
  }
  if (code === 'PAB') code = 'USD'; // en Panamá circula el dólar a la par
  const sure = codeHits.length > 0 || CURRENCY_WORDS.some(([re]) => re.test(low));
  return {
    currency: code && isCurrency(code) ? code : null,
    conf: (code ? (sure && !curDoubt ? 'high' : 'low') : 'none') as Confidence,
    curDoubt,
    usAddr,
  };
}

const FISCAL_MARKS: readonly (readonly [RegExp, string])[] = [
  // El Salvador: DTE con NRC y número de control «DTE-01-…».
  [/\bNRC\s*:|\bDTE-\d{2}-[A-Z0-9]{4}/i, 'SLV'],
];

function detectCountry(lines: readonly string[]): string | null {
  for (const l of lines.slice(0, 12)) {
    const ln = ` ${norm(l).replace(/[^a-z ]/g, ' ')} `;
    for (const [n, iso3] of COUNTRY_NAMES) if (ln.includes(` ${n} `)) return iso3;
  }
  // Señas de la factura electrónica de cada país cuando no se imprime el nombre del país.
  const T = lines.join('\n');
  for (const [re, iso3] of FISCAL_MARKS) if (re.test(T)) return iso3;
  return null;
}

const SKIP_MERCHANT =
  /factura|recibo|receipt|fecha|\bdate\b|\btel[eé]?f?\b|\btel[eé]fono|phone|\bnit\b|\bruc\b|\bc[eé]d(ula)?\b|\brfc\b|www|@|http|invoice|ticket|tiquete|cliente|customer|direcci|address|caja|cajero|mesa|orden|order|^no\.?|^n[°º]|gracias|thank|electr[oó]nica|clave|consecutivo|serie/i;

function readMerchant(lines: readonly string[]): string {
  for (const l of lines.slice(0, 6)) {
    const letters = (l.match(/[A-Za-zÁÉÍÓÚÑáéíóúñ]/g) ?? []).length;
    if (
      letters >= 4 &&
      letters / l.length > 0.6 &&
      /[A-Za-zÁÉÍÓÚÑáéíóúñ]{4,}/.test(l) &&
      !SKIP_MERCHANT.test(l)
    )
      return l
        .replace(/[^\wÁÉÍÓÚÑáéíóúñ&.,' -]/g, '')
        .trim()
        .slice(0, 40);
  }
  return '';
}

function readInvoiceNo(T: string): string {
  const m =
    T.match(
      /(?:factura|fact\.?|invoice|recibo|receipt|ticket|tiquete|folio|boleta|comprobante|serie\s+\w+)\s*(?:electr[oó]nica\s*)?(?:no\.?|n[°º]|#|num(?:ero)?\.?)?\s*[:#]?\s*([A-Z0-9][A-Z0-9\-/]{2,})/i,
    ) ?? T.match(/(?:\bno\.|\bn[°º]|#)\s*[:#]?\s*([A-Z0-9][A-Z0-9\-/]{2,})/i);
  const v = m?.[1] ?? '';
  return /\d/.test(v) ? v : '';
}

function readPayMethod(T: string, cash: number | null): PayMethod {
  const card =
    /tarjeta|\bvisa\b|master|amex|\bcard\b|d[eé]bito|cr[eé]dito|credomatic|\bpos\b/i.test(T);
  const cashW = /efectivo|\bcash\b/i.test(T);
  if (card && cashW) return cash ? 'efectivo' : 'tarjeta';
  if (card) return 'tarjeta';
  if (cashW) return 'efectivo';
  if (/transferencia|sinpe|transfer\b|dep[oó]sito/i.test(T)) return 'transferencia';
  if (/uber|didi|cabify|paypal|apple pay|google pay/i.test(T)) return 'app';
  return '';
}

function readItems(lines: readonly string[]): string {
  const its: string[] = [];
  for (const l of lines) {
    const m =
      /^\W{0,3}(\d{1,3})\s*[xX]?\s+([A-Za-zÁÉÍÓÚÑáéíóúñ][A-Za-zÁÉÍÓÚÑáéíóúñ0-9 .,'/&-]{2,40}?)\s+\$?\s?\d[\d.,]*\s*$/.exec(
        l,
      );
    if (m && !RX.total.test(l) && !RX.sub.test(l))
      its.push((Number(m[1]) > 1 ? `${m[1]} ` : '') + (m[2] ?? '').trim());
  }
  return its.slice(0, 6).join(', ').slice(0, 160);
}

function readPrintedRate(T: string, total: number | null): number {
  const tc = T.match(
    /(?:tasa|tipo)\s*de\s*cambio[^\d\n]*(?:\n[^\d\n]*)?(\d{1,5}(?:[.,]\d{1,4})?)/i,
  );
  if (tc) {
    const v = parseNum(tc[1]);
    if (v > 1) return v;
  }
  if (total != null) {
    const td = T.match(/total\s*d[oó0]lares?\s*:?\s*\$?\s*(\d{1,6}(?:[.,]\d{1,2})?)/i);
    if (td) {
      const v = parseNum(td[1]);
      if (v > 0 && total / v > 1) return round2(total / v);
    }
  }
  return 0;
}

/** Extrae los datos estructurados del texto de una factura. Nunca inventa: lo dudoso queda en «low». */
export function parseReceipt(text: string, ctx: ParseContext = {}): ParsedReceipt {
  const now = ctx.now ?? new Date();
  const lines = String(text || '')
    .split(/\r?\n/)
    .map((l) =>
      l
        .replace(/\s+/g, ' ')
        // Restos del borde de la foto (líneas de cuadrícula, sombras) que el OCR lee como «|», «—», «_»
        .replace(/^[\s|[\]{}—–_~!'"“”‘’`*+=<>-]+/, '')
        .replace(/[\s|[\]{}—–_~!'"“”‘’`+=<>-]+$/, '')
        .trim(),
    )
    .filter(Boolean);
  const T = lines.join('\n');
  const low = norm(T);
  const ctxCode = currencyOfCountry(ctx.country) ?? '';

  // Fecha
  const usFormat = (ctx.country ?? '') === 'USA' || /\b[A-Z]{2}\s+\d{5}\b/.test(T);
  const range = ctx.tourStart && ctx.tourEnd ? { start: ctx.tourStart, end: ctx.tourEnd } : null;
  const dates = findDates(lines, { usFormat, year: now.getFullYear(), range });
  const d0 = dates[0];

  // Total
  const tot = readTotal(lines, ctxCode);

  // Moneda y país
  const cur = readCurrency(T, low, ctxCode, tot.total);
  const named = detectCountry(lines);
  const namedOk =
    !!named &&
    (!cur.currency ||
      cur.currency === 'USD' ||
      currencyOfCountry(named) === cur.currency ||
      !countryOfCurrency(cur.currency));
  let country: string | null = null;
  if (namedOk) country = named;
  else if (cur.usAddr && cur.currency === 'USD') country = COUNTRY_BY.USA ? 'USA' : null;
  else if (
    cur.currency &&
    cur.currency !== 'USD' &&
    (!ctx.country || currencyOfCountry(ctx.country) !== cur.currency)
  )
    country = countryOfCurrency(cur.currency);

  // Hora y categoría
  const tm = findTime(lines);
  const cl = classifyText(low, tm?.time ?? null, tm?.sure ?? false);

  const merchant = readMerchant(lines);
  const invoice = readInvoiceNo(T);
  const conf: ConfMap = {
    date: d0 ? ((d0.pri === 0 && !d0.old) || inRange(d0.date, range) ? 'high' : 'low') : 'none',
    time: tm ? (tm.sure ? 'high' : 'low') : 'none',
    amount: tot.total != null ? tot.conf : 'none',
    currency: cur.conf,
    country: country ? (namedOk ? 'high' : 'low') : 'none',
    merchant: merchant ? 'low' : 'none',
    invoice: invoice ? 'high' : 'none',
    cat: cl.cat ? 'low' : 'none',
  };

  return {
    date: d0?.date ?? null,
    time: tm?.time ?? null,
    timeSure: tm?.sure ?? false,
    total: tot.total,
    candidates: tot.candidates,
    scores: tot.scores,
    computed: tot.computed,
    currency: cur.currency,
    curDoubt: cur.curDoubt,
    country,
    merchant,
    invoice,
    cat: cl.cat,
    hint: cl.hint,
    byTime: cl.byTime,
    concept: cl.cat ? buildConcept(cl.cat, ctx.team) : '',
    subtotal: tot.subtotal,
    tax: tot.tax,
    discount: tot.discount,
    tip: tot.tip,
    payMethod: readPayMethod(T, tot.cash),
    items: readItems(lines),
    printedRate: readPrintedRate(T, tot.total),
    conf,
  };
}
