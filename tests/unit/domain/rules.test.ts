import { describe, expect, it } from 'vitest';
import { buildConcept, buildDetail, mealOfTime } from '../../../src/domain/categories.ts';
import { countryOfCurrency, currencyOfCountry, flagOf } from '../../../src/domain/geo.ts';
import { fmtAmount, parseNum } from '../../../src/domain/money.ts';
import {
  alertsOf,
  amountIssue,
  applyConcept,
  blockers,
  docName,
  findDuplicate,
  formatDocId,
  statusOf,
} from '../../../src/domain/rules.ts';
import { makeInvoice } from '../helpers.ts';

describe('números', () => {
  it.each([
    ['1.234,56', 1234.56],
    ['1,234.56', 1234.56],
    ['12,5', 12.5],
    ['1,234', 1234],
    ['48.000', 48],
    ['0,002', 0.002],
    ['0,5', 0.5],
    ['1 500', 1500],
    ['-3.5', -3.5],
    ['abc', NaN],
    ['', NaN],
  ])('parseNum(%s) = %s', (s, v) => {
    expect(parseNum(s)).toBe(v);
  });
  it('fmtAmount', () => {
    expect(fmtAmount(1234.5)).toBe('1,234.50');
    expect(fmtAmount(null)).toBe('—');
  });
});

describe('concepto de 17 caracteres', () => {
  it('combina comida y equipo sin pasar de 17', () => {
    expect(buildConcept('cena', 'fem')).toBe('Cena Eq. Femenino');
    expect(buildConcept('desayuno', 'masc')).toBe('Desayuno Eq. Masc');
    expect(buildConcept('hidratacion', 'staff')).toBe('Hidratación Staff');
    for (const c of ['desayuno', 'almuerzo', 'hidratacion', 'merienda'] as const)
      for (const t of ['fem', 'masc', 'mixto', 'staff', 'todos'] as const)
        expect(buildConcept(c, t).length).toBeLessThanOrEqual(17);
    expect(buildConcept('hotel', '')).toBe('Hotel');
    expect(buildConcept('', 'fem')).toBe('');
  });
  it('detalle ampliado y comida por hora', () => {
    expect(
      buildDetail({
        cat: 'cena',
        team: 'fem',
        merchant: 'Soda X',
        invoiceNo: '12',
        issueTime: '20:00',
      }),
    ).toBe('Cena – Equipo femenino · Soda X · Fact. 12 · Hora 20:00');
    expect(mealOfTime('07:30')).toBe('desayuno');
    expect(mealOfTime('12:00')).toBe('almuerzo');
    expect(mealOfTime('19:00')).toBe('cena');
    expect(mealOfTime('')).toBe('');
  });
});

describe('países y monedas', () => {
  it('moneda habitual y país de una moneda propia', () => {
    expect(currencyOfCountry('CRI')).toBe('CRC');
    expect(currencyOfCountry('PAN')).toBe('USD');
    expect(countryOfCurrency('GTQ')).toBe('GTM');
    expect(countryOfCurrency('EUR')).toBeNull();
    expect(flagOf('CRI')).toBe('🇨🇷');
  });
});

describe('reglas de facturas', () => {
  it('ID y nombre estándar', () => {
    expect(formatDocId(7)).toBe('F-00007');
    const e = makeInvoice({
      issueDate: '2026-11-14',
      country: 'CRI',
      merchant: 'Soda La Cancha S.A.',
      docId: 'F-00007',
    });
    expect(docName(e)).toBe('2026-11-14_CRI_SODA_LA_CANCHA_SA_F-00007');
  });

  it('duplicados: mismo archivo, misma factura, mismo total y fecha', () => {
    const a = makeInvoice({
      id: 'a',
      fileHash: 'h1',
      invoiceNo: 'A-100',
      merchant: 'Hotel Uno',
      total: 50,
      currency: 'USD',
      issueDate: '2026-11-01',
    });
    expect(findDuplicate(makeInvoice({ id: 'b', fileHash: 'h1' }), [a])?.why).toBe(
      'es el mismo archivo',
    );
    expect(
      findDuplicate(makeInvoice({ id: 'b', invoiceNo: 'a100', merchant: 'HOTEL UNO' }), [a])?.why,
    ).toMatch(/factura/);
    expect(
      findDuplicate(makeInvoice({ id: 'b', total: 50, currency: 'USD', issueDate: '2026-11-01' }), [
        a,
      ])?.why,
    ).toBe('mismo total y misma fecha');
    expect(
      findDuplicate(makeInvoice({ id: 'b', total: 50, currency: 'USD', issueDate: '2026-11-02' }), [
        a,
      ]),
    ).toBeNull();
    expect(findDuplicate(makeInvoice({ id: 'b', fileHash: 'h1', notDup: ['a'] }), [a])).toBeNull();
  });

  it('estado y bloqueos para validar', () => {
    const ok = makeInvoice({
      issueDate: '2026-11-01',
      total: 10,
      currency: 'USD',
      country: 'USA',
      cat: 'hotel',
      concept: 'Hotel',
    });
    expect(blockers(ok, [ok])).toEqual([]);
    const meal = applyConcept(makeInvoice({ ...ok, cat: '' }), 'cena', '');
    expect(blockers(meal, [meal])).toContain('equipo');
    const dup = makeInvoice({ ...ok, id: 'd', dupOf: ok.id });
    expect(statusOf(dup, [ok, dup])).toBe('duplicate');
    expect(blockers(dup, [ok, dup])).toContain('resolver el posible duplicado');
    expect(statusOf(makeInvoice({ state: 'validated' }), [])).toBe('validated');
  });

  it('monto alto o dudoso se pide confirmar, salvo confirmado', () => {
    expect(amountIssue(makeInvoice({ total: 2350, currency: 'USD', cat: 'cena' }))).toBe('alto');
    expect(amountIssue(makeInvoice({ total: 20, currency: 'USD', conf: { amount: 'low' } }))).toBe(
      'dudoso',
    );
    expect(amountIssue(makeInvoice({ total: 2350, currency: 'USD', totalConfirmed: true }))).toBe(
      '',
    );
  });

  it('alertas de inconsistencia', () => {
    const now = new Date('2026-12-04T12:00:00');
    const e = makeInvoice({
      subtotal: 100,
      tax: 13,
      total: 150,
      issueDate: '2027-01-30',
      country: 'CRI',
      currency: 'GTQ',
    });
    const al = alertsOf(e, now);
    expect(al.some((x) => x.includes('no coincide'))).toBe(true);
    expect(al).toContain('la fecha de emisión está en el futuro');
    expect(al.some((x) => x.includes('GTQ'))).toBe(true);
  });
});
