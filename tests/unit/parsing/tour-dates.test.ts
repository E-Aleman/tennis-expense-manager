import { describe, expect, it } from 'vitest';
import { alertsOf, blockers, outsideTour, tourRangeText } from '../../../src/domain/rules.ts';
import { inRange } from '../../../src/domain/text.ts';
import { classifyText } from '../../../src/parsing/classify.ts';
import { findDates, findTime } from '../../../src/parsing/dates.ts';
import { mergeReads } from '../../../src/parsing/merge.ts';
import { parseReceipt } from '../../../src/parsing/receipt.ts';
import { makeInvoice } from '../helpers.ts';

const now = new Date('2026-12-04T12:00:00');
const tour = { startDate: '2026-11-18', endDate: '2026-11-23' };

describe('fechas de la gira', () => {
  it('inRange incluye un día de margen a cada lado y sin rango es false', () => {
    const r = { start: '2026-11-18', end: '2026-11-23' };
    expect(inRange('2026-11-17', r)).toBe(true);
    expect(inRange('2026-11-24', r)).toBe(true);
    expect(inRange('2026-11-16', r)).toBe(false);
    expect(inRange('2026-11-25', r)).toBe(false);
    expect(inRange('2026-11-20', null)).toBe(false);
  });

  it('una fecha ambigua se resuelve por la gira; sin gira queda dd/mm', () => {
    const l = ['Fecha 11/10/2026'];
    expect(findDates(l, { usFormat: false, year: 2026 })[0]?.date).toBe('2026-10-11');
    const range = { start: '2026-11-05', end: '2026-11-15' };
    expect(findDates(l, { usFormat: false, year: 2026, range })[0]?.date).toBe('2026-11-10');
  });

  it('prefiere la fecha que cae en la gira sobre otras fechas impresas', () => {
    const l = ['Resolución del 2024-11-19', 'Emitida 20/11/2026'];
    const range = { start: '2026-11-18', end: '2026-11-23' };
    expect(findDates(l, { usFormat: false, year: 2026, range })[0]?.date).toBe('2026-11-20');
  });

  it('una fecha dentro de la gira tiene confianza alta aunque no diga «fecha»', () => {
    const r = parseReceipt('TIENDA\n20/11/26 10:00\nTotal 1,000', {
      country: 'CRI',
      now,
      tourStart: '2026-11-18',
      tourEnd: '2026-11-23',
    });
    expect(r.date).toBe('2026-11-20');
    expect(r.conf.date).toBe('high');
  });

  it('factura fuera de la gira: aviso y bloqueo hasta que el usuario confirme la fecha', () => {
    const e = makeInvoice({ issueDate: '2026-11-02' });
    expect(outsideTour(e, tour)).toBe(true);
    expect(alertsOf(e, now, tour).join()).toContain('fuera de la gira (18/11/2026 – 23/11/2026)');
    expect(blockers(e, [e], tour)).toContain('confirmar la fecha fuera de la gira');
    const ok = { ...e, dateConfirmed: true };
    expect(blockers(ok, [ok], tour)).not.toContain('confirmar la fecha fuera de la gira');
    // Sin fechas en la gira (giras antiguas) no hay aviso ni bloqueo.
    expect(outsideTour(e, {})).toBe(false);
    expect(tourRangeText({})).toBe('');
    expect(outsideTour(makeInvoice({ issueDate: '2026-11-20' }), tour)).toBe(false);
  });
});

describe('lecturas reales: detalles del OCR', () => {
  it('hora «12 14» después de la fecha (el OCR perdió los dos puntos)', () => {
    expect(findTime(['Hora de Impresion: 19/11/2026. - 12 14 -'])).toEqual({
      time: '12:14',
      sure: true,
    });
  });

  it('dos lecturas con horas distintas: la hora queda dudosa y la comida no se adivina', () => {
    const a = parseReceipt('RESTAURANTE\n19/11/2026 17:14\nTotal 5,000', { country: 'CRI', now });
    const b = parseReceipt('RESTAURANTE\n19/11/2026 12:14\nTotal 5,000', { country: 'CRI', now });
    expect(a.cat).toBe('cena');
    const m = mergeReads(a, b);
    expect(m.conf.time).toBe('low');
    expect(m.cat).toBe('');
    expect(m.hint).toBe('comida');
  });

  it('colones: «2,70» en una lectura y «2,700» en otra son el mismo total', () => {
    const a = parseReceipt('GRAN TOTAL ₡: 2,70', { country: 'CRI', now });
    const b = parseReceipt('TOTAL ₡: 2,700', { country: 'CRI', now });
    expect(mergeReads(a, b).total).toBe(2700);
  });

  it('quita los restos del borde de la foto al inicio y final de cada línea', () => {
    const r = parseReceipt('| — Total ¢ 23,540 |\n—— TARJETAS ON ¢ 23,540 _', {
      country: 'CRI',
      now,
    });
    expect(r.total).toBe(23540);
  });

  it('un «7» suelto en la línea siguiente no es el total', () => {
    const r = parseReceipt('Total ¢ 2,100\nTOTAL:\n7 aa', { country: 'CRI', now });
    expect(r.total).toBe(2100);
  });

  it('supermercado antes que comida; farmacia por «farmac»', () => {
    expect(classifyText('corporacion supermercados unidos pollo coca', null, false).cat).toBe(
      'super',
    );
    expect(classifyText('farmacity s.a.', null, false).cat).toBe('farmacia');
    expect(classifyText('soda la esquina sandwich', '12:30', true).cat).toBe('almuerzo');
  });
});
