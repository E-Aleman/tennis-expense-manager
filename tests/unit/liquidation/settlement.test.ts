import { describe, expect, it } from 'vitest';
import {
  exchangeLoss,
  rateFromInput,
  rateOptions,
  suggestRate,
  usdOf,
  USD_RATE,
} from '../../../src/liquidation/rates.ts';
import {
  b90Text,
  balanceMessage,
  canExport,
  exportPlan,
  MAX_ROWS,
  missingForItf,
  planFunds,
  totals,
  toItf,
} from '../../../src/liquidation/settlement.ts';
import { crc, fund, validInvoice } from '../helpers.ts';

describe('tipos de cambio', () => {
  it('dos modos de ingreso', () => {
    expect(rateFromInput('500', 'localPerUsd')).toEqual({
      usdPerUnit: 0.002,
      mode: 'localPerUsd',
      input: 500,
    });
    expect(rateFromInput('0,002', 'usdPerLocal')).toEqual({
      usdPerUnit: 0.002,
      mode: 'usdPerLocal',
      input: 0.002,
    });
    expect(rateFromInput('0', 'localPerUsd')).toBeNull();
    expect(rateFromInput('abc', 'localPerUsd')).toBeNull();
    expect(usdOf(5000, crc)).toBeCloseTo(10);
  });

  it('sugiere el último tipo de la tabla con fecha ≤ al gasto', () => {
    const t = [
      { id: 'a', currency: 'CRC', date: '2026-11-01', usdPerUnit: 1 / 510, mode: 'localPerUsd' as const, input: 510, note: '', createdAt: 'x' },
      { id: 'b', currency: 'CRC', date: '2026-11-10', usdPerUnit: 1 / 505, mode: 'localPerUsd' as const, input: 505, note: '', createdAt: 'x' },
    ];
    expect(suggestRate('CRC', '2026-11-05', t)?.id).toBe('a');
    expect(suggestRate('CRC', '2026-11-20', t)?.id).toBe('b');
    expect(suggestRate('CRC', '2026-10-01', t)?.id).toBe('a');
    expect(suggestRate('USD', '2026-11-05', t)).toBeNull();
    expect(suggestRate('GTQ', '2026-11-05', t)).toBeNull();
  }); // prettier-ignore

  it('ofrece primero la opción más favorable para el entrenador', () => {
    const t = [{ id: 'a', currency: 'CRC', date: '2026-11-01', usdPerUnit: 1 / 510, mode: 'localPerUsd' as const, input: 510, note: '', createdAt: 'x' }];
    const o = rateOptions({ currency: 'CRC', date: '2026-11-05', amount: 15990, printedRate: 490 }, t);
    expect(o.map((x) => x.key)).toEqual(['impreso', 'tabla']); // 490 da más USD que 510
    const adv = rateOptions({ currency: 'CRC', date: '2026-11-05', amount: 15990, printedRate: 490 }, t, 'low');
    expect(adv[0]?.key).toBe('tabla');
    expect(rateOptions({ currency: 'USD', date: null, amount: 10 }, t)[0]?.rate).toEqual(USD_RATE);
  }); // prettier-ignore

  it('diferencia cambiaria', () => {
    const x = exchangeLoss(100, 48000, 510)!;
    expect(x.bank).toBe(480);
    expect(x.loss).toBeCloseTo(5.88, 2);
    expect(exchangeLoss(0, 1, 1)).toBeNull();
  });
});

describe('fondos y saldo', () => {
  it('saldo final = anterior + anticipos − gastos − devoluciones', () => {
    const exps = [
      toItf(validInvoice(1))!,
      toItf(validInvoice(2, { currency: 'USD', total: 30, rate: USD_RATE }))!,
    ];
    const T = totals(exps, [
      fund({ kind: 'prev', amount: -5 }),
      fund({ kind: 'itf', amount: 100 }),
      fund({ kind: 'other', amount: 25000, currency: 'CRC', rate: crc }),
      fund({ kind: 'returned', amount: 20 }),
    ]);
    expect(T.exp).toBeCloseTo(40);
    expect(T.adv).toBeCloseTo(150);
    expect(T.final).toBeCloseTo(-5 + 150 - 40 - 20);
    expect(balanceMessage(T.final).kind).toBe('owe');
    expect(balanceMessage(-3).kind).toBe('refund');
    expect(balanceMessage(0.001).kind).toBe('zero');
  });

  it('consolida varios anticipos ITF en la fila 90 y las otras fuentes en 91–95', () => {
    const others = Array.from({ length: 7 }, (_, i) => fund({ kind: 'other', amount: 10 + i }));
    const p = planFunds([fund({ kind: 'itf', amount: 100 }), fund({ kind: 'itf', amount: 50 }), ...others], null);
    expect(p.rows[90]).toMatchObject({ currency: 'USD', amount: 150, consolidated: true });
    expect(p.rows[91]?.amount).toBe(10);
    expect(p.rows[94]?.amount).toBe(13);
    expect(p.rows[95]).toMatchObject({ amount: 14 + 15 + 16, consolidated: true });
    expect(p.detail).toHaveLength(9);
    expect(p.notes).toHaveLength(2);
  }); // prettier-ignore

  it('balance B/F de un formulario anterior en la fila 89', () => {
    const p = planFunds([fund({ kind: 'prev', amount: 99 })], { from: 1, usd: 42 });
    expect(p.rows[89]).toMatchObject({ amount: 42, carry: true });
    expect(b90Text([], { from: 1, usd: 42 })).toContain('Balance B/F from form 1');
  });

  it('texto B90 con conversión y límite de líneas', () => {
    const t = b90Text(
      [fund({ kind: 'itf', amount: 25000, currency: 'CRC', rate: crc, source: 'Transf. 1' })],
      null,
    );
    expect(t).toBe('ITF 01/11/2026 - Transf. 1: 25,000.00 CRC (1 USD = 500 CRC) = 50.00 USD');
    const many = Array.from({ length: 12 }, (_, i) => fund({ kind: 'other', amount: i + 1 }));
    expect(b90Text(many, null).split('\n')).toHaveLength(10);
  });
});

describe('plan de exportación', () => {
  it('detiene si hay facturas sin validar o incompletas: nunca omite gastos', () => {
    const p = exportPlan([validInvoice(1), validInvoice(2, { rate: null }), validInvoice(3, { state: 'review' })], [], { from: '', to: '', multi: false });
    expect(p.exps).toHaveLength(1);
    expect(p.incomplete[0]?.missing).toEqual(['tipo de cambio']);
    expect(p.unvalidated).toHaveLength(1);
    expect(canExport(p)).toBe(false);
    expect(missingForItf(validInvoice(4, { country: null, concept: '' }))).toEqual(['país', 'concepto']);
  }); // prettier-ignore

  it('respeta el límite de 78 filas', () => {
    const many = Array.from({ length: MAX_ROWS + 5 }, (_, i) => validInvoice(i + 1));
    const p = exportPlan(many, [], { from: '', to: '', multi: false });
    expect(p.over).toBe(true);
    expect(p.forms).toHaveLength(0);
    expect(canExport(p)).toBe(false);
  });

  it('varios formularios encadenados: no omite gastos, no repite anticipos y el saldo cuadra', () => {
    const many = Array.from({ length: 170 }, (_, i) => validInvoice(i + 1, { total: 1000 + i }));
    const funds = [fund({ kind: 'itf', amount: 500 }), fund({ kind: 'returned', amount: 10 })];
    const p = exportPlan(many, funds, { from: '', to: '', multi: true });
    expect(p.forms.map((f) => f.exps.length)).toEqual([78, 78, 14]);
    expect(p.forms.flatMap((f) => f.exps.map((e) => e.id)).sort()).toEqual(
      many.map((e) => e.id).sort(),
    );
    expect(p.forms[0]?.funds).toHaveLength(2);
    expect(p.forms[1]?.funds).toHaveLength(0);
    expect(p.forms[1]?.carry).toEqual({ from: 1, usd: p.forms[0]?.balance });
    expect(p.forms.at(-1)?.balance).toBeCloseTo(p.totals.final, 6);
    expect(canExport(p)).toBe(true);
  });

  it('filtra gastos y fondos por el mismo rango de fechas', () => {
    const p = exportPlan(
      [validInvoice(1, { issueDate: '2026-11-02' }), validInvoice(2, { issueDate: '2026-12-02' })],
      [
        fund({ kind: 'itf', amount: 1, date: '2026-11-03' }),
        fund({ kind: 'itf', amount: 1, date: '2026-12-03' }),
      ],
      { from: '2026-11-01', to: '2026-11-30', multi: false },
    );
    expect(p.exps).toHaveLength(1);
    expect(p.funds).toHaveLength(1);
  });

  it('avisa números de recibo repetidos y comprobantes faltantes', () => {
    const p = exportPlan([validInvoice(1, { receipt: '7' }), validInvoice(2, { receipt: '7', fileIds: [] })], [], { from: '', to: '', multi: false });
    expect(p.duplicateReceipts).toEqual(['7']);
    expect(p.missingFiles).toHaveLength(1);
  }); // prettier-ignore
});
