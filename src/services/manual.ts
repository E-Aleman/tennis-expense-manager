import { currencyOfCountry } from '../domain/geo.ts';
import { todayISO } from '../domain/text.ts';
import type { Invoice, Tour } from '../domain/types.ts';
import { USD_RATE } from '../liquidation/rates.ts';
import { nowISO, uid } from '../storage/ids.ts';
import { addInvoice } from '../storage/repo.ts';

/** Gasto escrito a mano (sin documento todavía): queda en la bandeja para completarlo. */
export function manualDraft(tour: Tour): Omit<Invoice, 'docId' | 'receipt'> {
  const t = nowISO();
  const country = tour.defaultCountry || null;
  const currency = currencyOfCountry(country);
  return {
    id: uid(),
    tourId: tour.id,
    state: 'review',
    issueDate: todayISO(),
    issueTime: null,
    merchant: '',
    invoiceNo: '',
    country,
    currency,
    subtotal: null,
    tax: null,
    discount: null,
    tip: null,
    total: null,
    totalCandidates: [],
    totalConfirmed: true,
    printedRate: 0,
    payMethod: '',
    cat: '',
    team: '',
    catHint: '',
    concept: '',
    detail: '',
    detailManual: false,
    items: '',
    conf: {},
    readVia: 'manual',
    ocrText: '',
    fileIds: [],
    fileHash: '',
    dupOf: null,
    dupWhy: '',
    notDup: [],
    rate: currency === 'USD' ? USD_RATE : null,
    uploadedAt: t,
    createdAt: t,
    updatedAt: t,
    validatedAt: null,
  };
}

export const createManualInvoice = (tour: Tour): Promise<Invoice> =>
  addInvoice(manualDraft(tour), null);
