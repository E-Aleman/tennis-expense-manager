import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { AppDB, setDB } from '../../../src/storage/db.ts';
import {
  addInvoice,
  deleteInvoice,
  deleteTour,
  mergeInvoices,
  markNotDuplicate,
  newTour,
  saveTour,
  getSetting,
  probeStorage,
} from '../../../src/storage/repo.ts';
import type { StoredFile } from '../../../src/domain/types.ts';
import { makeInvoice } from '../helpers.ts';

let db: AppDB;
let n = 0;

beforeEach(() => {
  db = new AppDB(`test-${++n}`);
  setDB(db);
});
afterEach(async () => {
  db.close();
  await db.delete();
  setDB(null);
});

const file = (id: string, sha = id): StoredFile => ({
  id,
  name: `${id}.jpg`,
  type: 'image/jpeg',
  size: 3,
  sha256: sha,
  data: new Uint8Array([1, 2, 3]).buffer,
  createdAt: '2026-11-01T00:00:00Z',
});

describe('repositorio local', () => {
  it('asigna F-00001 correlativo, nº de recibo por gira y guarda el archivo íntegro', async () => {
    const t = await saveTour(newTour({ name: 'Gira' }), true);
    expect(await getSetting('currentTour')).toBe(t.id);
    const a = await addInvoice(makeInvoice({ id: 'a', tourId: t.id, receipt: '' }), file('f1'));
    const b = await addInvoice(makeInvoice({ id: 'b', tourId: t.id, receipt: '' }), file('f2'));
    expect([a.docId, b.docId]).toEqual(['F-00001', 'F-00002']);
    expect([a.receipt, b.receipt]).toEqual(['1', '2']);
    expect(a.fileHash).toBe('f1');
    const stored = await db.files.get('f1');
    expect(new Uint8Array(stored!.data)).toEqual(new Uint8Array([1, 2, 3]));
  });

  it('el ID no se reutiliza al borrar', async () => {
    const t = await saveTour(newTour());
    const a = await addInvoice(makeInvoice({ id: 'a', tourId: t.id }), null);
    await deleteInvoice(a.id);
    const b = await addInvoice(makeInvoice({ id: 'b', tourId: t.id }), null);
    expect(b.docId).toBe('F-00002');
  });

  it('si la transacción falla no queda nada a medias', async () => {
    const t = await saveTour(newTour());
    await addInvoice(makeInvoice({ id: 'a', tourId: t.id }), file('f1'));
    // Mismo id de factura: add() falla y el archivo f2 no debe quedar guardado.
    await expect(addInvoice(makeInvoice({ id: 'a', tourId: t.id }), file('f2'))).rejects.toThrow();
    expect(await db.files.get('f2')).toBeUndefined();
    expect(await getSetting('docSeq')).toBe(1);
  });

  it('«es la misma»: une las fotos en un solo registro y limpia el duplicado', async () => {
    const t = await saveTour(newTour());
    const a = await addInvoice(makeInvoice({ id: 'a', tourId: t.id, total: 10 }), file('f1'));
    await addInvoice(
      makeInvoice({ id: 'b', tourId: t.id, dupOf: a.id, merchant: 'Soda' }),
      file('f2'),
    );
    const m = await mergeInvoices('a', 'b');
    expect(m.fileIds).toEqual(['f1', 'f2']);
    expect(m.merchant).toBe('Soda');
    expect(await db.invoices.get('b')).toBeUndefined();
    expect(await db.files.count()).toBe(2);
  });

  it('«no es duplicado» se recuerda', async () => {
    const t = await saveTour(newTour());
    await addInvoice(makeInvoice({ id: 'a', tourId: t.id }), null);
    await addInvoice(makeInvoice({ id: 'b', tourId: t.id, dupOf: 'a', dupWhy: 'x' }), null);
    await markNotDuplicate('b');
    const b = await db.invoices.get('b');
    expect(b?.dupOf).toBeNull();
    expect(b?.notDup).toEqual(['a']);
  });

  it('borrar la gira elimina sus facturas y archivos y cambia la gira activa', async () => {
    const t1 = await saveTour(newTour({ name: 'Uno' }), true);
    const t2 = await saveTour(newTour({ name: 'Dos', createdAt: '2027-01-01' }));
    await addInvoice(makeInvoice({ id: 'a', tourId: t1.id }), file('f1'));
    await deleteTour(t1.id);
    expect(await db.invoices.count()).toBe(0);
    expect(await db.files.count()).toBe(0);
    expect(await getSetting('currentTour')).toBe(t2.id);
  });

  it('prueba de escritura', async () => {
    await expect(probeStorage()).resolves.toBeUndefined();
  });
});
