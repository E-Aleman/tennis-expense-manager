import { buildConcept, buildDetail, isMeal, type CatKey, type TeamChoice } from './categories.ts';
import { countryName, countryOfCurrency, currencyOfCountry } from './geo.ts';
import { fmtAmount, isNum } from './money.ts';
import { asciiName, fmtDate, inRange, norm } from './text.ts';
import type { Invoice, Tour } from './types.ts';

/** F-00001 */
export const formatDocId = (n: number): string => `F-${String(n).padStart(5, '0')}`;
export const docIdNumber = (id: string): number => {
  const m = /^F-(\d+)$/.exec(id);
  return m ? Number(m[1]) : 0;
};

/** Nombre estándar del documento: AAAA-MM-DD_PAIS_ESTABLECIMIENTO_ID */
export function docName(
  e: Pick<Invoice, 'issueDate' | 'country' | 'merchant' | 'concept' | 'docId'>,
): string {
  const who =
    asciiName(String(e.merchant || e.concept || 'SIN_COMERCIO').replace(/\./g, ''))
      .toUpperCase()
      .replace(/_+/g, '_')
      .slice(0, 30) || 'SIN_COMERCIO';
  return [e.issueDate || 'sin-fecha', e.country || 'XXX', who, e.docId].join('_');
}

/** Estado visible de una factura guardada. */
export type VisibleStatus = 'validated' | 'review' | 'duplicate';
export const STATUS_LABEL: Record<VisibleStatus | 'pending' | 'processing' | 'error', string> = {
  pending: 'Pendiente',
  processing: 'Procesando',
  review: 'Requiere revisión',
  validated: 'Validada',
  duplicate: 'Posible duplicado',
  error: 'Error',
};

export function statusOf(e: Invoice, all: readonly Invoice[]): VisibleStatus {
  if (e.dupOf && all.some((x) => x.id === e.dupOf)) return 'duplicate';
  return e.state === 'validated' ? 'validated' : 'review';
}

/** Valor de referencia aproximado en USD, solo para detectar montos fuera de lo normal. */
const REF_USD: Record<string, number> = {
  CRC: 0.002,
  GTQ: 0.13,
  HNL: 0.04,
  NIO: 0.027,
  MXN: 0.055,
  COP: 0.00025,
  DOP: 0.016,
  PEN: 0.27,
  CLP: 0.0011,
  ARS: 0.001,
  BRL: 0.18,
  EUR: 1.1,
  GBP: 1.27,
  BOB: 0.145,
  PYG: 0.00013,
  UYU: 0.025,
  JMD: 0.0064,
  TTD: 0.147,
  CAD: 0.72,
  BZD: 0.5,
  BSD: 1,
  BBD: 0.5,
  XCD: 0.37,
  HTG: 0.0076,
  VES: 0.02,
  USD: 1,
};

const roughUsd = (e: Pick<Invoice, 'total' | 'currency' | 'rate'>): number => {
  if (!isNum(e.total)) return NaN;
  if (e.rate && e.rate.usdPerUnit > 0) return e.total * e.rate.usdPerUnit;
  const r = e.currency ? REF_USD[e.currency] : undefined;
  return r ? e.total * r : NaN;
};

const amountLimit = (cat: CatKey | ''): number =>
  ({
    hotel: 2500,
    vuelo: 3000,
    inscripcion: 2000,
    material: 1500,
    transporte: 800,
    combustible: 500,
  })[cat as string] ?? (isMeal(cat) ? 400 : 600);

/** «alto» si parece excesivo para la categoría, «dudoso» si la lectura no es segura. */
export function amountIssue(e: Invoice): '' | 'alto' | 'dudoso' {
  if (!isNum(e.total) || e.total === 0 || e.totalConfirmed) return '';
  const u = roughUsd(e);
  if (isNum(u) && u > amountLimit(e.cat)) return 'alto';
  if (e.conf.amount === 'low') return 'dudoso';
  return '';
}

/** Lo que falta preguntar sobre el concepto. */
export function askOf(
  e: Pick<Invoice, 'concept' | 'cat' | 'catHint' | 'team'>,
): ('cat' | 'meal' | 'team')[] {
  if (e.concept && !e.cat) return []; // concepto escrito a mano
  if (!e.cat) return [e.catHint === 'comida' ? 'meal' : 'cat'];
  if (isMeal(e.cat) && !e.team) return ['team'];
  return [];
}

/** Aplica tipo de gasto y equipo: recompone concepto y detalle (salvo detalle manual). */
export function applyConcept(e: Invoice, cat: CatKey | '', team?: TeamChoice): Invoice {
  const r: Invoice = { ...e, cat, team: team ?? e.team, catHint: '' };
  r.concept = buildConcept(r.cat, r.team);
  if (!r.detailManual) r.detail = buildDetail(r);
  return r;
}

type TourDates = Pick<Tour, 'startDate' | 'endDate'> | null | undefined;

/** Fechas de la gira en texto: «18/11/2026 – 23/11/2026». */
export const tourRangeText = (t: TourDates): string =>
  t?.startDate && t.endDate ? `${fmtDate(t.startDate)} – ${fmtDate(t.endDate)}` : '';

/**
 * La fecha de emisión cae fuera de las fechas de la gira (si la gira las tiene).
 * Se acepta un día de margen a cada lado por los husos horarios.
 */
export function outsideTour(e: Pick<Invoice, 'issueDate'>, t: TourDates): boolean {
  if (!e.issueDate || !t?.startDate || !t.endDate) return false;
  return !inRange(e.issueDate, { start: t.startDate, end: t.endDate });
}

/** Inconsistencias entre los datos (avisos, no bloquean). */
export function alertsOf(e: Invoice, now = new Date(), tour?: TourDates): string[] {
  const out: string[] = [];
  if (outsideTour(e, tour))
    out.push(
      `la fecha de emisión (${fmtDate(e.issueDate ?? '')}) está fuera de la gira (${tourRangeText(tour)})`,
    );
  const n = (v: number | null) => (isNum(v) ? v : 0);
  if (isNum(e.total) && isNum(e.subtotal) && e.subtotal > 0) {
    const calc = e.subtotal + n(e.tax) - n(e.discount) + n(e.tip);
    const tol = Math.max(1, e.total * 0.02);
    if (
      Math.abs(calc - e.total) > tol &&
      Math.abs(e.subtotal + n(e.tax) - n(e.discount) - e.total) > tol
    )
      out.push(
        `subtotal + impuestos − descuentos + propina (${fmtAmount(calc)}) no coincide con el total`,
      );
    if (e.subtotal > e.total * 1.02 && !isNum(e.discount))
      out.push('el subtotal es mayor que el total');
  }
  if (e.issueDate) {
    const d = new Date(`${e.issueDate}T12:00:00`).getTime();
    const day = 864e5;
    if (d - now.getTime() > 2 * day) out.push('la fecha de emisión está en el futuro');
    else if (now.getTime() - d > 400 * day) out.push('la fecha de emisión tiene más de un año');
  }
  if (e.country && e.currency && e.currency !== 'USD') {
    const cc = currencyOfCountry(e.country);
    if (cc && cc !== e.currency && countryOfCurrency(e.currency))
      out.push(`la moneda (${e.currency}) no es la habitual de ${countryName(e.country)}`);
  }
  if (e.conf.time === 'low' && e.issueTime) out.push('la hora no indica AM/PM: revísala');
  return out;
}

/** Lo que impide validar una factura. */
export function blockers(e: Invoice, all: readonly Invoice[], tour?: TourDates): string[] {
  const out: string[] = [];
  if (!e.issueDate) out.push('fecha de emisión');
  else if (outsideTour(e, tour) && !e.dateConfirmed)
    out.push('confirmar la fecha fuera de la gira');
  if (!(isNum(e.total) && e.total > 0)) out.push('total');
  if (!e.currency) out.push('moneda');
  if (!e.country) out.push('país');
  if (!e.concept) out.push('categoría o concepto');
  for (const a of askOf(e))
    out.push(a === 'team' ? 'equipo' : a === 'meal' ? 'qué comida fue' : 'qué fue');
  if (amountIssue(e)) out.push('confirmar el total');
  if (statusOf(e, all) === 'duplicate') out.push('resolver el posible duplicado');
  return [...new Set(out)];
}

/** Posible duplicado: mismo archivo, mismo nº de factura y comercio, o mismo total y fecha. */
export function findDuplicate(
  e: Invoice,
  pool: readonly Invoice[],
): { other: Invoice; why: string } | null {
  const skip = (x: Invoice) => x.id === e.id || e.notDup.includes(x.id) || x.notDup.includes(e.id);
  const nm = (v: string) => norm(v).replace(/[^a-z0-9]/g, '');
  for (const x of pool)
    if (!skip(x) && e.fileHash && x.fileHash === e.fileHash)
      return { other: x, why: 'es el mismo archivo' };
  for (const x of pool) {
    if (skip(x) || !e.invoiceNo || !x.invoiceNo) continue;
    const a = nm(e.invoiceNo);
    if (
      a.length >= 3 &&
      a === nm(x.invoiceNo) &&
      (!e.merchant || !x.merchant || nm(e.merchant).slice(0, 6) === nm(x.merchant).slice(0, 6))
    )
      return { other: x, why: `mismo número de factura (${e.invoiceNo})` };
  }
  for (const x of pool) {
    if (skip(x) || x.tourId !== e.tourId) continue;
    const same =
      isNum(x.total) &&
      isNum(e.total) &&
      x.currency === e.currency &&
      Math.abs(x.total - e.total) <= Math.max(0.011, e.total * 0.001);
    if (same && x.issueDate && e.issueDate && x.issueDate === e.issueDate)
      return { other: x, why: 'mismo total y misma fecha' };
  }
  return null;
}
