import { describe, expect, it } from 'vitest';
import { mergeReads } from '../../../src/parsing/merge.ts';
import { parseReceipt } from '../../../src/parsing/receipt.ts';
import { classifyText } from '../../../src/parsing/classify.ts';
import { findDates, findTime } from '../../../src/parsing/dates.ts';

const now = new Date('2026-12-04T12:00:00');

describe('mergeReads (doble pasada de OCR)', () => {
  it('un total leído en las dos pasadas gana confianza', () => {
    const a = parseReceipt('Total 25.00', { now });
    const b = parseReceipt('TOTAL 25.00\nVisa pagado 25.00', { now });
    expect(a.conf.amount).toBe('low');
    const m = mergeReads(a, b);
    expect(m.total).toBe(25);
    expect(m.conf.amount).toBe('high');
  });

  it('completa con la segunda lectura lo que falta en la primera', () => {
    const a = parseReceipt('Total 25.00', { now });
    const b = parseReceipt('RESTAURANTE DEMO\nFecha: 02/11/2026 14:10\nTotal 25.00', {
      country: 'CRI',
      now,
    });
    const m = mergeReads(a, b);
    expect(m.date).toBe('2026-11-02');
    expect(m.time).toBe('14:10');
    expect(m.merchant).toBe('RESTAURANTE DEMO');
    expect(m.cat).toBe('almuerzo');
    expect(m.conf.date).toBe('high');
  });

  it('una hora segura reemplaza una ambigua y recalcula la comida', () => {
    const a = parseReceipt('RESTAURANTE\n8:30\nTotal 10.00', { now });
    const b = parseReceipt('RESTAURANTE\n20:30\nTotal 10.00', { now });
    const m = mergeReads(a, b);
    expect(m.time).toBe('20:30');
    expect(m.timeSure).toBe(true);
    expect(m.cat).toBe('cena');
  });

  it('un total leído reemplaza al calculado cuando coinciden', () => {
    const a = parseReceipt('Subtotal 10.00\nIVA 1.30\nT0TAL ilegible', { now });
    expect(a.computed).toContain(11.3);
    const b = parseReceipt('Total 11.30', { now });
    const m = mergeReads(a, b);
    expect(m.total).toBe(11.3);
    expect(m.computed).toContain(11.3);
  });
});

describe('fechas y horas', () => {
  it('dd/mm frente a mm/dd según el formato', () => {
    expect(findDates(['05/11/2026'], { usFormat: false, year: 2026 })[0]?.date).toBe('2026-11-05');
    expect(findDates(['05/11/2026'], { usFormat: true, year: 2026 })[0]?.date).toBe('2026-05-11');
    expect(findDates(['25/11/26'], { usFormat: true, year: 2026 })[0]?.date).toBe('2026-11-25');
  });

  it('meses abreviados en inglés y año de dos dígitos', () => {
    expect(findDates(['Nov 3, 26'], { usFormat: false, year: 2026 })[0]?.date).toBe('2026-11-03');
  });

  it('AM/PM y medianoche', () => {
    expect(findTime(['12:15 AM'])).toEqual({ time: '00:15', sure: true });
    expect(findTime(['1:05 p.m.'])).toEqual({ time: '13:05', sure: true });
    expect(findTime(['Hora 07.45'])).toEqual({ time: '07:45', sure: true });
    expect(findTime(['sin hora'])).toBeNull();
  });
});

describe('classifyText', () => {
  it('reconoce comidas explícitas, hotel, transporte e hidratación', () => {
    expect(classifyText('desayuno buffet', null, false).cat).toBe('desayuno');
    expect(classifyText('room 204 2 nights', null, false).cat).toBe('hotel');
    expect(classifyText('gasolinera uno', null, false).cat).toBe('combustible');
    expect(classifyText('gatorade 600ml', null, false).cat).toBe('hidratacion');
    expect(classifyText('farmacia fischel', null, false).cat).toBe('farmacia');
    expect(classifyText('nada reconocible', null, false)).toEqual({
      cat: '',
      hint: '',
      byTime: false,
    });
  });
});
