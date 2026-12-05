import { describe, expect, it } from 'vitest';
import { crc32, entryBytes, entryText, readZip, writeZip } from '../../../src/excel/zip.ts';
import { baseWorkbook, baseZip, totalsByCurrency } from '../../../src/excel/base-export.ts';
import { buildXlsx, colLetter, xmlEscape } from '../../../src/excel/xlsx.ts';
import { makeInvoice } from '../helpers.ts';

const enc = (s: string) => new TextEncoder().encode(s);

describe('ZIP propio', () => {
  it('crc32 conocido', () => {
    expect(crc32(enc('123456789'))).toBe(0xcbf43926);
  });

  it('escribe y vuelve a leer (comprimido y sin comprimir)', () => {
    const big = enc('a'.repeat(5000));
    const z = writeZip([
      { name: 'a.txt', data: big },
      { name: 'ñ/b.bin', data: new Uint8Array([1, 2, 3]), store: true },
    ]);
    const ents = readZip(z);
    expect(ents.map((e) => e.name)).toEqual(['a.txt', 'ñ/b.bin']);
    expect(ents[0]!.method).toBe(8);
    expect(entryText(ents[0]!)).toBe('a'.repeat(5000));
    expect([...entryBytes(ents[1]!)]).toEqual([1, 2, 3]);
  });

  it('copia una entrada leída byte a byte, sin recomprimir', () => {
    const z1 = writeZip([{ name: 'x.xml', data: enc('<x>'.repeat(300)) }]);
    const e = readZip(z1)[0]!;
    const z2 = writeZip([e, { name: 'y.txt', data: enc('nuevo') }]);
    const e2 = readZip(z2)[0]!;
    expect(e2.raw).toEqual(e.raw);
    expect(e2.crc).toBe(e.crc);
  });

  it('rechaza archivos que no son ZIP', () => {
    expect(() => readZip(enc('no soy un zip, solo texto plano'))).toThrow(/ZIP/);
  });
});

describe('Excel de la base consolidada', () => {
  it('columnas y escape XML', () => {
    expect(colLetter(0)).toBe('A');
    expect(colLetter(25)).toBe('Z');
    expect(colLetter(26)).toBe('AA');
    expect(xmlEscape('a<b>&"c"')).toBe('a&lt;b&gt;&amp;&quot;c&quot;');
  });

  it('genera un libro válido con dos hojas y XML bien formado', () => {
    const list = [
      makeInvoice({
        id: 'a',
        docId: 'F-00001',
        total: 8487,
        currency: 'CRC',
        merchant: 'Soda <La> & Co',
      }),
      makeInvoice({ id: 'b', docId: 'F-00002', total: 12.4, currency: 'USD' }),
      makeInvoice({ id: 'c', docId: 'F-00003', total: 1000, currency: 'CRC' }),
    ];
    const ents = readZip(baseWorkbook(list, { tours: [], all: list, files: {} }));
    const names = ents.map((e) => e.name);
    expect(names).toContain('xl/worksheets/sheet1.xml');
    expect(names).toContain('xl/worksheets/sheet2.xml');
    const parser = new DOMParser();
    for (const e of ents.filter((x) => x.name.endsWith('.xml'))) {
      const doc = parser.parseFromString(entryText(e), 'application/xml');
      expect(doc.getElementsByTagName('parsererror').length, e.name).toBe(0);
    }
    expect(entryText(ents.find((e) => e.name === 'xl/worksheets/sheet1.xml')!)).toContain(
      'Soda &lt;La&gt; &amp; Co',
    );
  });

  it('totales por moneda sin mezclar monedas', () => {
    const list = [
      makeInvoice({ total: 8487, currency: 'CRC' }),
      makeInvoice({ total: 1000.25, currency: 'CRC' }),
      makeInvoice({ total: 12.4, currency: 'USD' }),
      makeInvoice({ total: null, currency: 'USD' }),
    ];
    expect(totalsByCurrency(list)).toEqual([
      { currency: 'CRC', count: 2, total: 9487.25 },
      { currency: 'USD', count: 1, total: 12.4 },
    ]);
  });

  it('ZIP con originales renombrados y copiados sin cambios', async () => {
    const list = [
      makeInvoice({ id: 'a', docId: 'F-00001', issueDate: '2026-11-14', country: 'CRI', merchant: 'Soda', fileIds: ['f1', 'f2'] }),
    ]; // prettier-ignore
    const bytes = new Uint8Array([9, 8, 7]);
    const z = await baseZip(
      list,
      { tours: [], all: list, files: {} },
      'Base.xlsx',
      async () => ({ type: 'image/jpeg', data: bytes.buffer }),
      () => 'jpg',
    );
    const ents = readZip(z);
    expect(ents.map((e) => e.name)).toEqual([
      'Base.xlsx',
      'Documentos/2026-11-14_CRI_SODA_F-00001.jpg',
      'Documentos/2026-11-14_CRI_SODA_F-00001_2.jpg',
    ]);
    expect([...entryBytes(ents[1]!)]).toEqual([9, 8, 7]);
  });

  it('nombres de hoja inválidos se corrigen', () => {
    const ents = readZip(buildXlsx([{ name: 'a/b:c', rows: [['x']], widths: [5] }]));
    expect(entryText(ents.find((e) => e.name === 'xl/workbook.xml')!)).toContain('name="a b c"');
  });
});
