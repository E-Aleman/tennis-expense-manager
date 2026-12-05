import { USD_RATE, rateFromInput } from '../../src/liquidation/rates.ts';
import type { Fund, Invoice } from '../../src/domain/types.ts';

export function makeInvoice(p: Partial<Invoice> = {}): Invoice {
  const t = '2026-11-01T10:00:00.000Z';
  return {
    id: 'x',
    docId: 'F-00001',
    tourId: 't1',
    state: 'review',
    issueDate: null,
    issueTime: null,
    receipt: '1',
    merchant: '',
    invoiceNo: '',
    country: null,
    currency: null,
    subtotal: null,
    tax: null,
    discount: null,
    tip: null,
    total: null,
    totalCandidates: [],
    totalConfirmed: false,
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
    rate: null,
    uploadedAt: t,
    createdAt: t,
    updatedAt: t,
    validatedAt: null,
    ...p,
  };
}

export const fund = (p: Partial<Fund> & Pick<Fund, 'kind' | 'amount'>): Fund => ({
  id: Math.random().toString(36).slice(2),
  tourId: 't1',
  date: '2026-11-01',
  source: '',
  currency: 'USD',
  rate: USD_RATE,
  createdAt: '2026-11-01T00:00:00Z',
  updatedAt: '2026-11-01T00:00:00Z',
  ...p,
});

export const crc = rateFromInput(500, 'localPerUsd')!; // 500 CRC = 1 USD

export const validInvoice = (i: number, p: Parameters<typeof makeInvoice>[0] = {}) =>
  makeInvoice({
    id: `e${i}`,
    state: 'validated',
    issueDate: `2026-11-${String((i % 28) + 1).padStart(2, '0')}`,
    receipt: String(i),
    country: 'CRI',
    concept: 'Taxi',
    currency: 'CRC',
    total: 5000,
    rate: crc,
    fileIds: [`f${i}`],
    ...p,
  });
