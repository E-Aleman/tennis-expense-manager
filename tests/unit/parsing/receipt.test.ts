import { describe, expect, it } from 'vitest';
import { parseReceipt } from '../../../src/parsing/receipt.ts';
import { RECEIPTS } from '../../fixtures/receipts.ts';

const now = new Date('2026-12-04T12:00:00');

describe('parseReceipt con facturas sintéticas', () => {
  for (const f of RECEIPTS) {
    it(f.name, () => {
      const r = parseReceipt(f.text, {
        country: f.country,
        now,
        tourStart: f.tour?.start ?? null,
        tourEnd: f.tour?.end ?? null,
      });
      const x = f.expect;
      expect(r.total).toBe(x.total);
      expect(r.conf.amount).toBe(x.totalConf);
      expect(r.currency).toBe(x.currency);
      expect(r.date).toBe(x.date);
      if (x.dateConf) expect(r.conf.date).toBe(x.dateConf);
      if (x.time !== undefined) expect(r.time).toBe(x.time);
      if (x.timeConf) expect(r.conf.time).toBe(x.timeConf);
      if (x.country !== undefined) expect(r.country).toBe(x.country);
      if (x.cat !== undefined) expect(r.cat).toBe(x.cat);
      if (x.candidate !== undefined) expect(r.candidates).toContain(x.candidate);
      if (x.invoice !== undefined) expect(r.invoice).toBe(x.invoice);
      if (x.printedRate !== undefined) expect(r.printedRate).toBe(x.printedRate);
    });
  }
});

describe('parseReceipt: nunca inventa datos', () => {
  it('texto vacío: todo vacío o sin leer', () => {
    const r = parseReceipt('', { now });
    expect(r.total).toBeNull();
    expect(r.date).toBeNull();
    expect(r.currency).toBeNull();
    expect(r.conf).toMatchObject({ amount: 'none', date: 'none', currency: 'none' });
  });

  it('no confunde efectivo, vuelto ni impuestos con el total', () => {
    const r = parseReceipt('Total 50.00\nEfectivo 100.00\nCambio 50.00\nIVA 6.50', { now });
    expect(r.total).toBe(50);
  });

  it('un monto pequeño con céntimos en colones solo por contexto se marca como USD dudoso', () => {
    const r = parseReceipt('TIENDA\nTotal 48.08', { country: 'CRI', now });
    expect(r.currency).toBe('USD');
    expect(r.curDoubt).toBe(true);
    expect(r.conf.currency).toBe('low');
  });

  it('hora de 12 h sin AM/PM queda como dudosa', () => {
    const r = parseReceipt('RESTAURANTE\n15/11/2026 8:30\nTotal 10.00', { country: 'CRI', now });
    expect(r.time).toBe('08:30');
    expect(r.conf.time).toBe('low');
    expect(r.cat).toBe(''); // no se deduce la comida de una hora dudosa
    expect(r.hint).toBe('comida');
  });

  it('fecha antigua: se acepta pero queda como dudosa (antes se descartaba)', () => {
    const r = parseReceipt('Fecha: 10/03/2021\nTotal 10.00', { now });
    expect(r.date).toBe('2021-03-10');
    expect(r.conf.date).toBe('low');
  });

  it('rechaza fechas imposibles', () => {
    const r = parseReceipt('Fecha: 31/02/2026\nTotal 10.00', { now });
    expect(r.date).toBeNull();
  });

  it('meses en español con «de»', () => {
    const r = parseReceipt('Emitida el 7 de octubre de 2026\nTotal 10.00', { now });
    expect(r.date).toBe('2026-10-07');
    expect(r.conf.date).toBe('high');
  });
});
