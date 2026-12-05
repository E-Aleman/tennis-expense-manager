import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { entryText, readZip, writeZip } from '../../../src/excel/zip.ts';
import {
  buildBackup,
  fromB64,
  previewRestore,
  readBackup,
  restoreBackup,
  toB64,
} from '../../../src/storage/backup.ts';
import { AppDB, setDB } from '../../../src/storage/db.ts';
import { legacyCountry, legacyCurrency } from '../../../src/storage/legacy.ts';
import {
  addInvoice,
  getSetting,
  newTour,
  saveTour,
  setSetting,
} from '../../../src/storage/repo.ts';
import { fund, makeInvoice } from '../helpers.ts';
import { sha256Hex } from '../../../src/storage/ids.ts';

let db: AppDB;
let n = 0;
beforeEach(() => {
  db = new AppDB(`backup-${++n}`);
  setDB(db);
});
afterEach(async () => {
  db.close();
  await db.delete();
  setDB(null);
});

const bytes = new Uint8Array([0xff, 0xd8, 0x01, 0x02, 0x03]);
const file = async (id: string) => ({
  id,
  name: `${id}.jpg`,
  type: 'image/jpeg',
  size: bytes.length,
  sha256: await sha256Hex(bytes.slice().buffer),
  data: bytes.slice().buffer,
  createdAt: '2026-11-01T00:00:00Z',
});

async function seed() {
  const t = await saveTour(newTour({ name: 'Gira A' }), true);
  await addInvoice(
    makeInvoice({ id: 'a', tourId: t.id, receipt: '', total: 10, currency: 'USD' }),
    await file('f1'),
  );
  await addInvoice(makeInvoice({ id: 'b', tourId: t.id, receipt: '' }), await file('f2'));
  await db.funds.put(fund({ kind: 'itf', amount: 100, tourId: t.id }));
  await db.rates.put({
    id: 'r1',
    currency: 'CRC',
    date: '2026-11-01',
    usdPerUnit: 0.002,
    mode: 'localPerUsd',
    input: 500,
    note: '',
    createdAt: 'x',
  });
  await setSetting('ai', { on: true, key: 'sk-ant-secreta' });
  await setSetting('itfTemplate', {
    name: 'mia.xlsx',
    data: new Uint8Array([1, 2, 3]).buffer,
    savedAt: 'x',
  });
  return t;
}

describe('respaldo y restauración', () => {
  it('ida y vuelta completa con «reemplazar» y archivos byte a byte', async () => {
    await seed();
    const zip = await buildBackup();
    const json = entryText(readZip(zip).find((e) => e.name === 'data.json')!);
    expect(json).not.toContain('sk-ant-secreta'); // la clave de la IA nunca sale del dispositivo
    expect(json).not.toContain('mia.xlsx'); // la plantilla propia solo si se pide

    await db.invoices.clear();
    await db.files.clear();
    await db.funds.clear();
    await db.invoices.put(makeInvoice({ id: 'zzz', docId: 'F-00099' }));

    const parsed = await readBackup(zip);
    expect(parsed.source).toBe('kambira');
    const prev = await previewRestore(parsed, 'replace');
    expect(prev.find((r) => r.kind === 'invoices')).toMatchObject({
      inBackup: 2,
      added: 2,
      removed: 1,
    });

    await restoreBackup(parsed, 'replace');
    expect((await db.invoices.toArray()).map((e) => e.docId).sort()).toEqual([
      'F-00001',
      'F-00002',
    ]);
    expect(new Uint8Array((await db.files.get('f1'))!.data)).toEqual(bytes);
    expect(await db.funds.count()).toBe(1);
    expect(await db.rates.count()).toBe(1);
    expect((await getSetting<{ key: string }>('ai'))?.key).toBe('sk-ant-secreta'); // se conserva
    expect(await getSetting('docSeq')).toBe(2);
  });

  it('incluye la plantilla propia si se pide', async () => {
    await seed();
    const zip = await buildBackup({ includeTemplate: true });
    await db.settings.delete('itfTemplate');
    await restoreBackup(await readBackup(zip), 'merge');
    const t = await getSetting<{ data: ArrayBuffer }>('itfTemplate');
    expect(new Uint8Array(t!.data)).toEqual(new Uint8Array([1, 2, 3]));
  });

  it('«combinar» renumera los ID F-0000X que ya usa otra factura', async () => {
    await seed();
    const zip = await buildBackup();
    await db.delete();
    db = new AppDB(`backup-${++n}`);
    setDB(db);
    const t = await saveTour(newTour({ name: 'Otra' }), true);
    await addInvoice(makeInvoice({ id: 'x', tourId: t.id, receipt: '' }), null); // F-00001
    const parsed = await readBackup(zip);
    const prev = await previewRestore(parsed, 'merge');
    expect(prev.find((r) => r.kind === 'invoices')).toMatchObject({
      added: 2,
      replaced: 0,
      removed: 0,
    });
    await restoreBackup(parsed, 'merge');
    const ids = (await db.invoices.toArray()).map((e) => e.docId).sort();
    expect(ids).toEqual(['F-00001', 'F-00002', 'F-00003']);
    expect(await getSetting('currentTour')).toBe(t.id);
    const next = await addInvoice(makeInvoice({ id: 'y', tourId: t.id, receipt: '' }), null);
    expect(next.docId).toBe('F-00004'); // el correlativo nunca retrocede
  });

  it('detecta un archivo dañado y no restaura nada', async () => {
    await seed();
    const ents = readZip(await buildBackup());
    const broken = writeZip(
      ents.map((e) =>
        e.name.startsWith('files/')
          ? { name: e.name, data: new Uint8Array([9, 9, 9]), store: true }
          : e,
      ),
    );
    await expect(readBackup(broken)).rejects.toThrow(/dañado/);
  });

  it('rechaza archivos que no son respaldos', async () => {
    await expect(
      readBackup(writeZip([{ name: 'otro.txt', data: new Uint8Array([1]) }])),
    ).rejects.toThrow(/data.json/);
    await expect(
      readBackup(writeZip([{ name: 'data.json', data: new TextEncoder().encode('{"app":"x"}') }])),
    ).rejects.toThrow(/No es un respaldo/);
    await expect(
      readBackup(writeZip([{ name: 'data.json', data: new TextEncoder().encode('{roto') }])),
    ).rejects.toThrow(/dañado/);
    await expect(
      readBackup(
        writeZip([
          { name: 'data.json', data: new TextEncoder().encode('{"app":"kambira","format":99}') },
        ]),
      ),
    ).rejects.toThrow(/más nueva/);
  });

  it('base64 de ida y vuelta', () => {
    const u = new Uint8Array(70000).map((_, i) => i % 256);
    expect(fromB64(toB64(u))).toEqual(u);
  });
});

describe('migración desde el prototipo', () => {
  /** Respaldo SINTÉTICO con la forma exacta del legacy (data.json + files/). */
  const legacyZip = () => {
    const data = {
      app: 'Liquidacion_Gira',
      version: 1,
      exportedAt: '2026-11-30T10:00:00Z',
      tours: [{ id: 't1', name: 'Gira vieja', coach: 'Entrenador Demo', period: 'NOVEMBER-26', claimNo: '12', defaultCountry: 'CRI-Costa-Rica', team: 'fem', createdAt: '2026-11-01' }],
      expenses: [
        { id: 'e1', tourId: 't1', docId: 'F-00007', date: '2026-11-14', time: '13:05', receipt: '1', country: 'CRI-Costa-Rica', concept: 'Almuerzo Eq. Fem', detail: 'Soda', currency: 'Costa Rican Colon', amount: 8487, rate: { usdPerUnit: 0.002, mode: 'localPerUsd', input: 500 }, fileId: 'fa', review: false, cat: 'almuerzo', team: 'fem', merchant: 'SODA', createdAt: '2026-11-14T10:00:00Z' },
        { id: 'e2', tourId: 't1', date: '2026-11-15', receipt: '2', country: 'GTM-Guatemala', concept: 'Hotel', currency: 'Guatemalan Quetzal', amount: null, rate: null, fileId: 'fb', review: true, createdAt: '2026-11-15T10:00:00Z' },
      ],
      funds: [
        { id: 'u1', tourId: 't1', kind: 'itf', date: '2026-11-01', source: 'ITF', currency: 'US Dollar', amount: 100, rate: { usdPerUnit: 1, mode: 'localPerUsd', input: 1 } },
        { id: 'u2', tourId: 't1', kind: 'itf', date: '2026-11-02', currency: 'Moneda rara', amount: 5, rate: null },
      ],
      rates: [{ id: 'r1', currency: 'Costa Rican Colon', date: '2026-11-01', usdPerUnit: 0.002, mode: 'localPerUsd', input: 500, note: 'Banco' }],
      files: [
        { id: 'fa', name: 'soda.jpg', type: 'image/jpeg', size: 5, path: 'files/fa.jpg' },
        { id: 'fb', name: 'hotel.jpg', type: 'image/jpeg', size: 5, path: 'files/fb.jpg' },
      ],
    }; // prettier-ignore
    return writeZip([
      { name: 'data.json', data: new TextEncoder().encode(JSON.stringify(data)) },
      { name: 'files/fa.jpg', data: bytes, store: true },
    ]);
  };

  it('convierte monedas y países a ISO, estados, montos y archivos', async () => {
    const p = await readBackup(legacyZip());
    expect(p.source).toBe('legacy');
    expect(p.tours[0]).toMatchObject({ defaultCountry: 'CRI', team: 'fem', claimNo: '12' });
    const [a, b] = p.invoices;
    expect(a).toMatchObject({ docId: 'F-00007', state: 'validated', country: 'CRI', currency: 'CRC', total: 8487, issueTime: '13:05', cat: 'almuerzo', fileIds: ['fa'] });
    expect(a!.rate).toEqual({ usdPerUnit: 0.002, mode: 'localPerUsd', input: 500 });
    expect(a!.fileHash).toBe(await sha256Hex(bytes.slice().buffer));
    expect(b).toMatchObject({ docId: 'F-00008', state: 'review', country: 'GTM', currency: 'GTQ', total: null, fileIds: [] });
    expect(p.funds).toHaveLength(1);
    expect(p.funds[0]).toMatchObject({ currency: 'USD', amount: 100 });
    expect(p.rates[0]).toMatchObject({ currency: 'CRC', input: 500 });
    expect(p.files).toHaveLength(1);
    expect(p.warnings.join(' ')).toMatch(/hotel\.jpg/);
    expect(p.warnings.join(' ')).toMatch(/omitido/);

    await restoreBackup(p, 'merge');
    expect(await db.invoices.count()).toBe(2);
    expect(await getSetting('docSeq')).toBe(8);
  }); // prettier-ignore

  it('conversiones sueltas', () => {
    expect(legacyCurrency('US Dollar')).toBe('USD');
    expect(legacyCurrency('EUR')).toBe('EUR');
    expect(legacyCurrency('Nada')).toBeNull();
    expect(legacyCountry('USA-United-States')).toBe('USA');
    expect(legacyCountry('')).toBeNull();
  });
});
