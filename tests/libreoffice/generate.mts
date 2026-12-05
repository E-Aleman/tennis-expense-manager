// Genera liquidaciones de ejemplo (datos SINTÉTICOS) con la plantilla publicada y escribe
// expected.json con los totales que calcula la app. recalc.py las abre en LibreOffice,
// recalcula todo y compara.
//   node tests/libreoffice/generate.mts <carpeta-de-salida>
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Fund, Invoice } from '../../src/domain/types.ts';
import { buildItfWorkbook } from '../../src/excel/itf.ts';
import { rateFromInput, USD_RATE } from '../../src/liquidation/rates.ts';
import { exportPlan } from '../../src/liquidation/settlement.ts';

const out = process.argv[2] ?? 'lo-out';
mkdirSync(out, { recursive: true });
const template = new Uint8Array(readFileSync('public/templates/itf-expense-form.xlsx'));
const tour = { coach: 'Entrenador Demo', claimNo: '1234', period: 'NOVEMBER-26' };
const t0 = '2026-11-01T00:00:00Z';

const inv = (i: number, p: Partial<Invoice>): Invoice =>
  ({
    id: `e${i}`, docId: `F-${i}`, tourId: 't', state: 'validated',
    issueDate: `2026-11-${String((i % 28) + 1).padStart(2, '0')}`, issueTime: null,
    receipt: String(i), merchant: '', invoiceNo: '', country: 'CRI', currency: 'CRC',
    subtotal: null, tax: null, discount: null, tip: null, total: 5000 + i * 37.25,
    totalCandidates: [], totalConfirmed: true, printedRate: 0, payMethod: '', cat: '', team: '',
    catHint: '', concept: 'Taxi', detail: '', detailManual: false, items: '', conf: {},
    readVia: 'manual', ocrText: '', fileIds: [], fileHash: '', dupOf: null, dupWhy: '', notDup: [],
    rate: rateFromInput(512.37, 'localPerUsd'), uploadedAt: t0, createdAt: t0, updatedAt: t0,
    validatedAt: t0, ...p,
  }) as Invoice; // prettier-ignore

const fund = (p: Partial<Fund> & Pick<Fund, 'kind' | 'amount'>): Fund => ({
  id: Math.random().toString(36).slice(2), tourId: 't', date: '2026-11-01', source: 'Ref', currency: 'USD',
  rate: USD_RATE, createdAt: t0, updatedAt: t0, ...p,
}); // prettier-ignore

const eur = rateFromInput(1.0832, 'usdPerLocal');
const gbp = rateFromInput(1.2671, 'usdPerLocal');
const gtq = rateFromInput(7.7412, 'localPerUsd');

const cases: Record<string, { invoices: Invoice[]; funds: Fund[] }> = {
  mezcla: {
    invoices: [
      inv(1, {}),
      inv(2, { currency: 'USD', total: 12.4, rate: USD_RATE, country: 'USA' }),
      inv(3, { currency: 'EUR', total: 20.5, rate: eur, country: 'ESP' }),
      inv(4, { currency: 'GBP', total: 9.99, rate: gbp, country: 'GBR' }),
      inv(5, { currency: 'GTQ', total: 1647, rate: gtq, country: 'GTM', receipt: 'A-5' }),
    ],
    funds: [
      fund({ kind: 'prev', amount: -15.3 }),
      fund({ kind: 'itf', amount: 300 }),
      fund({ kind: 'itf', amount: 25000, currency: 'CRC', rate: rateFromInput(505, 'localPerUsd')! }),
      fund({ kind: 'other', amount: 40, currency: 'EUR', rate: eur! }),
      fund({ kind: 'returned', amount: 7.5 }),
    ],
  },
  completo78: { invoices: Array.from({ length: 78 }, (_, i) => inv(i + 1, {})), funds: [fund({ kind: 'itf', amount: 900 })] },
  cadena: {
    invoices: Array.from({ length: 170 }, (_, i) => inv(i + 1, i % 3 ? {} : { currency: 'USD', total: 10 + i, rate: USD_RATE })),
    funds: [fund({ kind: 'itf', amount: 1500 }), ...Array.from({ length: 7 }, (_, i) => fund({ kind: 'other', amount: 10 + i }))],
  },
}; // prettier-ignore

const expected: Record<string, { N86: number; N97: number; N100: number }> = {};
for (const [name, c] of Object.entries(cases)) {
  const P = exportPlan(c.invoices, c.funds, { from: '', to: '', multi: true });
  if (P.incomplete.length || P.unvalidated.length) throw new Error(`Caso ${name} incompleto`);
  for (const f of P.forms) {
    const wb = buildItfWorkbook(template, tour, f.exps, f.funds, f.carry);
    const file = `${name}_F${f.idx}.xlsx`;
    writeFileSync(join(out, file), wb.bytes);
    expected[file] = { N86: wb.expTotal, N97: wb.sub, N100: wb.balance };
  }
  const last = P.forms.at(-1);
  if (!last || Math.abs(last.balance - P.totals.final) > 1e-6)
    throw new Error(`Caso ${name}: el saldo de la cadena no cuadra con el total de la app`);
}
writeFileSync(join(out, 'expected.json'), JSON.stringify(expected, null, 2));
console.log(`Generados ${Object.keys(expected).length} formularios en ${out}`);
