import { COUNTRY_BY, CURRENCY_BY } from '../domain/geo.ts';
import { norm } from '../domain/text.ts';
import type { Fund, Tour } from '../domain/types.ts';
import {
  b90Text,
  balanceCF,
  FIRST_ROW,
  fundRowUsd,
  MAX_ROWS,
  planFunds,
  type Carry,
  type FundPlan,
  type ItfExpense,
} from '../liquidation/settlement.ts';
import { xmlEscape } from './xlsx.ts';
import { entryText, readZip, writeZip, type ZipEntry, type ZipInput } from './zip.ts';

/** Únicas partes que se modifican; todas las demás se copian byte a byte. */
export const MODIFIED_PARTS = [
  'xl/worksheets/sheet1.xml',
  'xl/workbook.xml',
  'xl/_rels/workbook.xml.rels',
  '[Content_Types].xml',
] as const;
export const REMOVED_PARTS = ['xl/calcChain.xml'] as const;

const numXml = (n: number): string => {
  if (!Number.isFinite(n)) throw new Error('Número inválido para el Excel');
  return String(n);
};

/** Número de serie de Excel para una fecha AAAA-MM-DD. */
export const excelSerial = (iso: string): number => {
  const [y, m, d] = iso.split('-').map(Number);
  return (Date.UTC(y ?? 1900, (m ?? 1) - 1, d ?? 1) - Date.UTC(1899, 11, 30)) / 86400000;
};

/** Editor de celdas sobre el XML original: reemplaza solo la celda indicada y conserva su estilo. */
export class SheetXml {
  x: string;
  constructor(xml: string) {
    this.x = xml;
  }

  private find(ref: string) {
    const k = `<c r="${ref}"`;
    const i = this.x.indexOf(k);
    if (i < 0) throw new Error(`La plantilla no tiene la celda ${ref}`);
    const gt = this.x.indexOf('>', i);
    const end = this.x[gt - 1] === '/' ? gt + 1 : this.x.indexOf('</c>', gt) + 4;
    const open = this.x.slice(i, gt + 1);
    const cell = this.x.slice(i, end);
    return {
      i,
      end,
      s: /\ss="(\d+)"/.exec(open)?.[1],
      f: /<f[^>]*\/>|<f[^>]*>[\s\S]*?<\/f>/.exec(cell)?.[0] ?? null,
    };
  }

  has(ref: string): boolean {
    return this.x.includes(`<c r="${ref}"`);
  }

  private put(
    ref: string,
    inner: string,
    attrs: { s?: string | undefined; t?: string | null } = {},
  ) {
    const c = this.find(ref);
    const s = attrs.s ?? c.s;
    const xml = `<c r="${ref}"${s != null ? ` s="${s}"` : ''}${attrs.t ? ` t="${attrs.t}"` : ''}${inner ? `>${inner}</c>` : '/>'}`;
    this.x = this.x.slice(0, c.i) + xml + this.x.slice(c.end);
  }

  num(ref: string, n: number, s?: string): void {
    this.put(ref, `<v>${numXml(n)}</v>`, { s });
  }

  str(ref: string, text: string): void {
    this.put(ref, `<is><t xml:space="preserve">${xmlEscape(text)}</t></is>`, { t: 'inlineStr' });
  }

  /** Conserva la fórmula original y escribe su valor en caché. */
  cached(ref: string, val: number | string): void {
    const c = this.find(ref);
    if (!c.f) throw new Error(`La celda ${ref} no tiene fórmula`);
    if (typeof val === 'number') this.put(ref, `${c.f}<v>${numXml(val)}</v>`);
    else this.put(ref, `${c.f}<v>${xmlEscape(val)}</v>`, { t: 'str' });
  }

  formula(ref: string, f: string, val: number | string): void {
    const v = typeof val === 'number' ? `<v>${numXml(val)}</v>` : `<v>${xmlEscape(val)}</v>`;
    this.put(ref, `<f>${xmlEscape(f)}</f>${v}`, { t: typeof val === 'number' ? null : 'str' });
  }

  /** Valor fijo que reemplaza la fórmula (p. ej. el tipo de cambio congelado en M). */
  value(ref: string, n: number): void {
    this.put(ref, `<v>${numXml(n)}</v>`);
  }
}

export type CoachInfo = readonly [name: string, code: string, region: string];

/** Lee la lista de entrenadores (AA9:AC38) de una plantilla ORIGINAL cargada por el usuario. */
export function readCoaches(template: Uint8Array): CoachInfo[] {
  const ents = readZip(template);
  const sheet = ents.find((e) => e.name === 'xl/worksheets/sheet1.xml');
  const ssE = ents.find((e) => e.name === 'xl/sharedStrings.xml');
  if (!sheet) return [];
  const ss = ssE
    ? [...entryText(ssE).matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) =>
        (m[1] ?? '').replace(/<rPh[\s\S]*?<\/rPh>/g, '').replace(/<[^>]+>/g, ''),
      )
    : [];
  const xml = entryText(sheet);
  const val = (ref: string): string => {
    const m = new RegExp(`<c r="${ref}"([^>]*?)(?:/>|>([\\s\\S]*?)</c>)`).exec(xml);
    if (!m) return '';
    const inner = m[2] ?? '';
    if (/t="s"/.test(m[1] ?? '')) return ss[Number(/<v>(\d+)<\/v>/.exec(inner)?.[1] ?? -1)] ?? '';
    if (/t="inlineStr"/.test(m[1] ?? '')) return inner.replace(/<[^>]+>/g, '');
    return /<v>(.*?)<\/v>/.exec(inner)?.[1] ?? '';
  };
  const out: CoachInfo[] = [];
  for (let r = 9; r <= 38; r++) {
    const name = val(`AA${r}`).trim();
    if (name) out.push([name, val(`AB${r}`), val(`AC${r}`)]);
  }
  return out;
}

/** Valor de la plantilla para un país (ISO3) o moneda (ISO 4217). */
const countryValue = (iso3: string) => COUNTRY_BY[iso3]?.template ?? iso3;
const currencyValue = (code: string) => CURRENCY_BY[code]?.template ?? code;

/** Escribe un importe en H (USD), I (EUR), J (GBP) o K+L (otra moneda) y el tipo en M. Devuelve N. */
function writeAmount(
  sh: SheetXml,
  r: number,
  cur: string,
  amount: number,
  usdPerUnit: number,
): number {
  if (cur === 'USD') {
    sh.num(`H${r}`, amount);
    sh.cached(`M${r}`, 1);
    return amount;
  }
  if (cur === 'EUR') sh.num(`I${r}`, amount);
  else if (cur === 'GBP') sh.num(`J${r}`, amount);
  else {
    sh.str(`K${r}`, currencyValue(cur));
    sh.num(`L${r}`, amount);
  }
  // El tipo aplicado queda FIJO en M (reemplaza la búsqueda en la hoja Rates): nunca se recalcula.
  sh.value(`M${r}`, usdPerUnit);
  return amount * usdPerUnit;
}

export interface ItfWorkbook {
  bytes: Uint8Array;
  expTotal: number;
  balance: number;
  sub: number;
  plan: FundPlan;
}

/**
 * Genera el formulario ITF sobre la plantilla original. Solo modifica las 4 partes de
 * MODIFIED_PARTS, elimina calcChain.xml, activa fullCalcOnLoad y escribe valores en caché.
 */
export function buildItfWorkbook(
  template: Uint8Array,
  tour: Pick<Tour, 'coach' | 'claimNo' | 'period'>,
  exps: readonly ItfExpense[],
  funds: readonly Fund[],
  carry: Carry | null,
  coaches: readonly CoachInfo[] = [],
): ItfWorkbook {
  if (exps.length > MAX_ROWS) throw new Error(`Más de ${MAX_ROWS} gastos en un formulario.`);
  const ents = readZip(template);
  const get = (n: string): ZipEntry => {
    const e = ents.find((x) => x.name === n);
    if (!e) throw new Error(`La plantilla no tiene ${n}`);
    return e;
  };
  const sh = new SheetXml(entryText(get('xl/worksheets/sheet1.xml')));

  // Encabezado
  const coach = coaches.find((c) => norm(c[0]) === norm(tour.coach));
  sh.str('C4', coach ? coach[0] : tour.coach);
  sh.formula('F4', 'IF(C4="","",IFERROR(VLOOKUP(C4,AA9:AB38,2,FALSE),""))', coach ? coach[1] : '');
  sh.cached('G4', '');
  sh.formula('C5', 'IF(C4="","",IFERROR(VLOOKUP(C4,AA9:AC38,3,FALSE),""))', coach ? coach[2] : '');
  if (tour.claimNo) {
    if (/^[1-9]\d{0,14}$/.test(tour.claimNo)) sh.num('J4', Number(tour.claimNo));
    else sh.str('J4', tour.claimNo);
  }
  sh.str('M4', tour.period || '');

  // Gastos, filas 8–85
  const sums = { H: 0, I: 0, J: 0, L: 0, N: 0 };
  exps.forEach((e, i) => {
    const r = FIRST_ROW + i;
    sh.num(`B${r}`, excelSerial(e.date), '41'); // 41 = formato de fecha de la propia plantilla
    if (/^[1-9]\d{0,14}$/.test(e.receipt)) sh.num(`C${r}`, Number(e.receipt));
    else sh.str(`C${r}`, e.receipt);
    sh.str(`D${r}`, countryValue(e.country));
    sh.str(`E${r}`, e.concept.slice(0, 17));
    const n = writeAmount(sh, r, e.currency, e.amount, e.rate.usdPerUnit);
    const col =
      e.currency === 'USD' ? 'H' : e.currency === 'EUR' ? 'I' : e.currency === 'GBP' ? 'J' : 'L';
    sums[col] += e.amount;
    sums.N += n;
    sh.cached(`N${r}`, n);
    sh.cached(`G${r}`, col === 'L' ? '<<< ENTER ACCOUNT CODE' : '');
    if (e.detail) sh.str(`Q${r}`, e.detail);
  });
  sh.cached('H86', sums.H);
  sh.cached('I86', sums.I);
  sh.cached('J86', sums.J);
  sh.cached('L86', sums.L);
  sh.cached('N86', sums.N);

  // Fondos, filas 89–96
  const plan = planFunds(funds, carry);
  for (let r = 89; r <= 96; r++) {
    const sp = plan.rows[r];
    const n = sp ? writeAmount(sh, r, sp.currency, sp.amount, sp.usdPerUnit) : 0;
    sh.cached(`N${r}`, n);
  }
  const txt = b90Text(funds, carry);
  if (txt) sh.str('B90', txt);
  const n = (r: number) => fundRowUsd(plan, r);
  const sub = n(89) + n(90) + n(91) + n(92) + n(93) + n(94) + n(95) - n(96);
  const bal = balanceCF(plan, sums.N);
  sh.cached('H97', sub);
  sh.cached('N97', sub);
  sh.cached('H98', sums.N);
  sh.cached('N98', sums.N);
  sh.cached('N100', bal);
  sh.cached('H100', bal);

  // Libro: recalcular al abrir y quitar calcChain (Excel lo regenera)
  const wb = entryText(get('xl/workbook.xml')).replace(
    /<calcPr([^>]*?)\s*\/>/,
    (_m, a: string) => `<calcPr${a.replace(/\sfullCalcOnLoad="[^"]*"/, '')} fullCalcOnLoad="1"/>`,
  );
  const rels = entryText(get('xl/_rels/workbook.xml.rels')).replace(
    /<Relationship [^>]*Target="calcChain\.xml"[^>]*\/>/,
    '',
  );
  const ct = entryText(get('[Content_Types].xml')).replace(
    /<Override PartName="\/xl\/calcChain\.xml"[^>]*\/>/,
    '',
  );
  const changed: Record<string, string> = {
    'xl/worksheets/sheet1.xml': sh.x,
    'xl/workbook.xml': wb,
    'xl/_rels/workbook.xml.rels': rels,
    '[Content_Types].xml': ct,
  };
  const enc = new TextEncoder();
  const out: ZipInput[] = [];
  for (const e of ents) {
    if ((REMOVED_PARTS as readonly string[]).includes(e.name)) continue;
    const c = changed[e.name];
    out.push(c != null ? { name: e.name, data: enc.encode(c), time: e.time, date: e.date } : e);
  }
  return { bytes: writeZip(out), expTotal: sums.N, balance: bal, sub, plan };
}
