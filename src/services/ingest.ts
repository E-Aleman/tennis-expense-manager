import { buildDetail, isMeal } from '../domain/categories.ts';
import { currencyOfCountry } from '../domain/geo.ts';
import { applyConcept, findDuplicate } from '../domain/rules.ts';
import type { ConfMap, Invoice, StoredFile, Tour } from '../domain/types.ts';
import { USD_RATE } from '../liquidation/rates.ts';
import type { ReceiptRead } from '../ocr/read.ts';
import { nowISO, uid } from '../storage/ids.ts';

/** Formatos aceptados en la carga masiva. */
export const ACCEPTED = /^(image\/(jpeg|png|webp|heic|heif)|application\/pdf)$/;
export const ACCEPT_ATTR =
  'image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf,.heic,.heif';

export const isAccepted = (f: { type: string; name: string }): boolean =>
  ACCEPTED.test(f.type) || /\.(jpe?g|png|webp|heic|heif|pdf)$/i.test(f.name);

/**
 * Construye la factura «por revisar» a partir de la lectura. No inventa datos:
 * lo que no se leyó queda vacío, y lo que viene del contexto de la gira se marca con confianza baja.
 */
export function draftFromRead(
  tour: Tour,
  file: StoredFile,
  read: ReceiptRead,
  pool: readonly Invoice[],
): Omit<Invoice, 'docId' | 'receipt'> {
  const r = read.r;
  const t = nowISO();
  const country = r.country ?? (tour.defaultCountry || null);
  const currency = r.currency ?? currencyOfCountry(country);
  const conf: ConfMap = { ...r.conf };
  if (!r.country && country) conf.country = 'low';
  if (!r.currency && currency) conf.currency = 'low';

  let e: Invoice = {
    id: uid(),
    docId: '',
    receipt: '',
    tourId: tour.id,
    state: 'review',
    issueDate: r.date,
    issueTime: r.time,
    merchant: r.merchant,
    invoiceNo: r.invoice,
    country,
    currency,
    subtotal: r.subtotal,
    tax: r.tax,
    discount: r.discount,
    tip: r.tip,
    total: r.total,
    totalCandidates: r.candidates,
    totalConfirmed: false,
    printedRate: r.printedRate,
    payMethod: r.payMethod,
    cat: '',
    team: '',
    catHint: r.hint,
    concept: '',
    detail: '',
    detailManual: false,
    items: r.items,
    conf,
    readVia: read.via,
    ocrText: read.text,
    fileIds: [file.id],
    fileHash: file.sha256,
    dupOf: null,
    dupWhy: '',
    notDup: [],
    rate: currency === 'USD' ? USD_RATE : null,
    uploadedAt: t,
    createdAt: t,
    updatedAt: t,
    validatedAt: null,
  };
  if (r.cat) e = applyConcept(e, r.cat, isMeal(r.cat) ? tour.team : '');
  else e.detail = buildDetail(e);

  const dup = findDuplicate(e, pool);
  if (dup) {
    e.dupOf = dup.other.id;
    e.dupWhy = dup.why;
  }
  const { docId: _d, receipt: _r, ...draft } = e;
  return draft;
}
