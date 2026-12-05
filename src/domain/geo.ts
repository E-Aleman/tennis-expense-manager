import { TEMPLATE_COUNTRIES, TEMPLATE_CURRENCIES } from './data/template-lists.ts';

/** País: se guarda por su código ISO 3166-1 alfa-3 (p. ej. «CRI»). */
export interface Country {
  iso3: string;
  a2: string;
  /** Valor exacto de la plantilla ITF, p. ej. «CRI-Costa-Rica». */
  template: string;
  /** Nombre en inglés tomado de la plantilla. */
  en: string;
  /** Nombre en español (Intl) o, si no hay, en inglés. */
  es: string;
}

/** Moneda: se guarda por su código ISO 4217 (p. ej. «CRC»). */
export interface Currency {
  code: string;
  /** Valor exacto de la plantilla ITF, p. ej. «Costa Rican Colon». */
  template: string;
  es: string;
}

const displayNames = (type: 'region' | 'currency'): Intl.DisplayNames | null => {
  try {
    return new Intl.DisplayNames(['es'], { type });
  } catch {
    return null;
  }
};
const dnRegion = displayNames('region');
const dnCurrency = displayNames('currency');

const localName = (dn: Intl.DisplayNames | null, code: string): string => {
  try {
    const n = dn?.of(code);
    return n && n !== code ? n : '';
  } catch {
    return '';
  }
};

export const COUNTRIES: readonly Country[] = TEMPLATE_COUNTRIES.map(([template, a2]) => {
  const en = template.slice(4).replace(/-/g, ' ');
  return {
    iso3: template.slice(0, 3),
    a2,
    template,
    en,
    es: (a2 && localName(dnRegion, a2)) || en,
  };
}).sort((a, b) => a.es.localeCompare(b.es, 'es'));

export const COUNTRY_BY: Readonly<Record<string, Country>> = Object.fromEntries(
  COUNTRIES.map((c) => [c.iso3, c]),
);

const TOP_CURRENCIES = ['USD', 'EUR', 'GBP'];

export const CURRENCIES: readonly Currency[] = (() => {
  const seen = new Set<string>();
  const list: Currency[] = [];
  for (const [template, code] of TEMPLATE_CURRENCIES) {
    if (!code || seen.has(code)) continue;
    seen.add(code);
    const es = localName(dnCurrency, code);
    list.push({ code, template, es: es ? es.charAt(0).toUpperCase() + es.slice(1) : template });
  }
  const rank = (c: string) => {
    const i = TOP_CURRENCIES.indexOf(c);
    return i < 0 ? 99 : i;
  };
  return list.sort((a, b) => rank(a.code) - rank(b.code) || a.es.localeCompare(b.es, 'es'));
})();

export const CURRENCY_BY: Readonly<Record<string, Currency>> = Object.fromEntries(
  CURRENCIES.map((c) => [c.code, c]),
);

export const isCurrency = (code: unknown): code is string =>
  typeof code === 'string' && code in CURRENCY_BY;

/** Moneda habitual de cada país (para sugerir la moneda). */
const COUNTRY_CUR: Readonly<Record<string, string>> = {
  CRI: 'CRC',
  GTM: 'GTQ',
  HND: 'HNL',
  NIC: 'NIO',
  PAN: 'USD',
  SLV: 'USD',
  ECU: 'USD',
  USA: 'USD',
  PRI: 'USD',
  VIR: 'USD',
  VGB: 'USD',
  TCA: 'USD',
  TLS: 'USD',
  FSM: 'USD',
  MHL: 'USD',
  PLW: 'USD',
  GUM: 'USD',
  ASM: 'USD',
  MEX: 'MXN',
  COL: 'COP',
  VEN: 'VES',
  PER: 'PEN',
  BOL: 'BOB',
  CHL: 'CLP',
  ARG: 'ARS',
  URY: 'UYU',
  PRY: 'PYG',
  BRA: 'BRL',
  DOM: 'DOP',
  HTI: 'HTG',
  JAM: 'JMD',
  TTO: 'TTD',
  BRB: 'BBD',
  BHS: 'BSD',
  BLZ: 'BZD',
  CUB: 'CUP',
  GUY: 'GYD',
  SUR: 'SRD',
  CAN: 'CAD',
  ATG: 'XCD',
  DMA: 'XCD',
  GRD: 'XCD',
  KNA: 'XCD',
  LCA: 'XCD',
  VCT: 'XCD',
  AIA: 'XCD',
  MSR: 'XCD',
  ABW: 'AWG',
  CYM: 'KYD',
  BMU: 'BMD',
  ANT: 'ANG',
  GBR: 'GBP',
  GGY: 'GBP',
  JEY: 'GBP',
  IMN: 'GBP',
  GIB: 'GIP',
  CHE: 'CHF',
  LIE: 'CHF',
  SWE: 'SEK',
  NOR: 'NOK',
  DNK: 'DKK',
  ISL: 'ISK',
  POL: 'PLN',
  CZE: 'CZK',
  HUN: 'HUF',
  ROU: 'RON',
  BGR: 'BGN',
  SRB: 'RSD',
  BIH: 'BAM',
  MKD: 'MKD',
  ALB: 'ALL',
  MDA: 'MDL',
  UKR: 'UAH',
  BLR: 'BYN',
  RUS: 'RUB',
  TUR: 'TRY',
  GEO: 'GEL',
  ARM: 'AMD',
  AZE: 'AZN',
  KAZ: 'KZT',
  UZB: 'UZS',
  KGZ: 'KGS',
  TJK: 'TJS',
  TKM: 'TMT',
  AUT: 'EUR',
  BEL: 'EUR',
  CYP: 'EUR',
  EST: 'EUR',
  FIN: 'EUR',
  FRA: 'EUR',
  DEU: 'EUR',
  GRC: 'EUR',
  IRL: 'EUR',
  ITA: 'EUR',
  LVA: 'EUR',
  LTU: 'EUR',
  LUX: 'EUR',
  MLT: 'EUR',
  NLD: 'EUR',
  PRT: 'EUR',
  SVK: 'EUR',
  SVN: 'EUR',
  ESP: 'EUR',
  AND: 'EUR',
  MCO: 'EUR',
  SMR: 'EUR',
  VAT: 'EUR',
  MNE: 'EUR',
  HRV: 'EUR',
  GUF: 'EUR',
  GLP: 'EUR',
  MTQ: 'EUR',
  MYT: 'EUR',
  BLM: 'EUR',
  MAF: 'EUR',
  SPM: 'EUR',
  ISR: 'ILS',
  ARE: 'AED',
  SAU: 'SAR',
  QAT: 'QAR',
  KWT: 'KWD',
  BHR: 'BHD',
  OMN: 'OMR',
  JOR: 'JOD',
  LBN: 'LBP',
  EGY: 'EGP',
  MAR: 'MAD',
  TUN: 'TND',
  DZA: 'DZD',
  LBY: 'LYD',
  NGA: 'NGN',
  GHA: 'GHS',
  KEN: 'KES',
  UGA: 'UGX',
  TZA: 'TZS',
  RWA: 'RWF',
  BDI: 'BIF',
  ETH: 'ETB',
  ZAF: 'ZAR',
  NAM: 'NAD',
  BWA: 'BWP',
  ZMB: 'ZMW',
  ZWE: 'USD',
  MWI: 'MWK',
  MOZ: 'MZN',
  MDG: 'MGA',
  MUS: 'MUR',
  SYC: 'SCR',
  SEN: 'XOF',
  CIV: 'XOF',
  BEN: 'XOF',
  BFA: 'XOF',
  MLI: 'XOF',
  NER: 'XOF',
  TGO: 'XOF',
  GNB: 'XOF',
  CMR: 'XAF',
  GAB: 'XAF',
  COG: 'XAF',
  TCD: 'XAF',
  CAF: 'XAF',
  GNQ: 'XAF',
  IND: 'INR',
  PAK: 'PKR',
  BGD: 'BDT',
  LKA: 'LKR',
  NPL: 'NPR',
  CHN: 'CNY',
  HKG: 'HKD',
  MAC: 'MOP',
  JPN: 'JPY',
  KOR: 'KRW',
  TWN: 'TWD',
  THA: 'THB',
  VNM: 'VND',
  KHM: 'KHR',
  LAO: 'LAK',
  MMR: 'MMK',
  MYS: 'MYR',
  SGP: 'SGD',
  IDN: 'IDR',
  PHL: 'PHP',
  BRN: 'BND',
  MNG: 'MNT',
  AUS: 'AUD',
  NZL: 'NZD',
  FJI: 'FJD',
  PNG: 'PGK',
  WSM: 'WST',
  TON: 'TOP',
  VUT: 'VUV',
  SLB: 'SBD',
  PYF: 'XPF',
  NCL: 'XPF',
};

/** Moneda habitual del país, si la plantilla la admite. */
export const currencyOfCountry = (iso3: string | null | undefined): string | null => {
  const c = iso3 ? COUNTRY_CUR[iso3] : undefined;
  return c && isCurrency(c) ? c : null;
};

const SHARED = new Set(['USD', 'EUR', 'XOF', 'XAF', 'XCD']);

/** País al que pertenece una moneda propia (no compartida entre varios países). */
export const countryOfCurrency = (code: string | null | undefined): string | null => {
  if (!code || SHARED.has(code)) return null;
  const k = Object.keys(COUNTRY_CUR).find((c) => COUNTRY_CUR[c] === code);
  return k && COUNTRY_BY[k] ? k : null;
};

export const countryName = (iso3: string | null | undefined): string =>
  (iso3 && COUNTRY_BY[iso3]?.es) || 'Sin país';

export const flagOf = (iso3: string | null | undefined): string => {
  const a2 = iso3 ? COUNTRY_BY[iso3]?.a2 : '';
  return a2 ? String.fromCodePoint(...[...a2].map((ch) => 127397 + ch.charCodeAt(0))) : '🌐';
};

/** Nombres (es/en, normalizados) para detectar el país en el texto de una factura. */
export const COUNTRY_NAMES: readonly (readonly [string, string])[] = (() => {
  const strip = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  const ambiguous = new Set([
    'niue', 'chad', 'oman', 'mali', 'togo', 'iran', 'iraq', 'laos', 'fiji',
  ]); // prettier-ignore
  const out: [string, string][] = [];
  for (const c of COUNTRIES) {
    for (const n of new Set([strip(c.es), strip(c.en)])) {
      if ((n.length >= 4 && !ambiguous.has(n)) || n === 'peru' || n === 'cuba')
        out.push([n, c.iso3]);
    }
  }
  return out.sort((a, b) => b[0].length - a[0].length);
})();
