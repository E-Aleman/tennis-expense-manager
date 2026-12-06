import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  buildItfWorkbook,
  excelSerial,
  MODIFIED_PARTS,
  readCoaches,
  REMOVED_PARTS,
} from '../../../src/excel/itf.ts';
import { buildItfOutput, fundsCsv, readme, receiptNames } from '../../../src/excel/itf-package.ts';
import { SheetXml } from '../../../src/excel/itf.ts';
import { entryText, readZip, writeZip } from '../../../src/excel/zip.ts';
import { rateFromInput, USD_RATE } from '../../../src/liquidation/rates.ts';
import { exportPlan, toItf, type ItfExpense } from '../../../src/liquidation/settlement.ts';
import { fund, validInvoice } from '../helpers.ts';

const TEMPLATE = new Uint8Array(readFileSync('public/templates/itf-expense-form.xlsx'));
const tour = {
  id: 't1',
  name: 'Gira Demo',
  coach: 'Entrenador Demo',
  period: 'NOVEMBER-26',
  claimNo: '1234',
  defaultCountry: 'CRI',
  team: '' as const,
  createdAt: '',
  updatedAt: '',
};
const eur = rateFromInput(1.1, 'usdPerLocal')!;
const exps: ItfExpense[] = [
  toItf(validInvoice(1, { issueDate: '2026-11-14', concept: 'Almuerzo Eq. Fem', detail: 'Soda & <Co>' }))!,
  toItf(validInvoice(2, { currency: 'USD', total: 12.4, rate: USD_RATE, country: 'USA' }))!,
  toItf(validInvoice(3, { currency: 'EUR', total: 20, rate: eur, country: 'ESP', receipt: 'A-7' }))!,
]; // prettier-ignore
const funds = [fund({ kind: 'itf', amount: 100 }), fund({ kind: 'prev', amount: -2.5 })];

const cell = (xml: string, ref: string) =>
  new RegExp(`<c r="${ref}"[^>]*?(?:/>|>[\\s\\S]*?</c>)`).exec(xml)?.[0] ?? '';

describe('formulario ITF sobre la plantilla original', () => {
  const wb = buildItfWorkbook(TEMPLATE, tour, exps, funds, null);
  const out = readZip(wb.bytes);
  const orig = readZip(TEMPLATE);
  const sheet = entryText(out.find((e) => e.name === 'xl/worksheets/sheet1.xml')!);

  it('las partes no modificadas son idénticas byte a byte', () => {
    for (const e of orig) {
      if ((MODIFIED_PARTS as readonly string[]).includes(e.name)) continue;
      const o = out.find((x) => x.name === e.name);
      if ((REMOVED_PARTS as readonly string[]).includes(e.name)) {
        expect(o, e.name).toBeUndefined();
        continue;
      }
      expect(o, e.name).toBeDefined();
      expect(Buffer.compare(Buffer.from(o!.raw), Buffer.from(e.raw)), e.name).toBe(0);
      expect([o!.method, o!.crc, o!.usize]).toEqual([e.method, e.crc, e.usize]);
    }
    expect(out.map((e) => e.name)).toEqual(
      orig.map((e) => e.name).filter((n) => n !== 'xl/calcChain.xml'),
    );
  });

  it('XML bien formado en todas las partes modificadas', () => {
    const p = new DOMParser();
    for (const n of MODIFIED_PARTS) {
      const doc = p.parseFromString(entryText(out.find((e) => e.name === n)!), 'application/xml');
      expect(doc.getElementsByTagName('parsererror').length, n).toBe(0);
    }
  });

  it('recalcular al abrir y sin calcChain', () => {
    expect(entryText(out.find((e) => e.name === 'xl/workbook.xml')!)).toMatch(
      /<calcPr[^>]*fullCalcOnLoad="1"/,
    );
    expect(entryText(out.find((e) => e.name === 'xl/_rels/workbook.xml.rels')!)).not.toContain(
      'calcChain',
    );
    expect(entryText(out.find((e) => e.name === '[Content_Types].xml')!)).not.toContain(
      'calcChain',
    );
  });

  it('mapeo de celdas: encabezado, gastos y fondos', () => {
    expect(cell(sheet, 'C4')).toContain('Entrenador Demo');
    expect(cell(sheet, 'F4')).toContain('IFERROR');
    expect(cell(sheet, 'J4')).toContain('<v>1234</v>');
    expect(cell(sheet, 'M4')).toContain('NOVEMBER-26');
    // Fila 8: CRC → K (moneda de la plantilla) + L, tipo fijo en M, fórmula en N con valor en caché
    expect(cell(sheet, 'B8')).toContain(`<v>${excelSerial('2026-11-14')}</v>`);
    expect(cell(sheet, 'B8')).toContain('s="41"');
    expect(cell(sheet, 'C8')).toContain('<v>1</v>');
    expect(cell(sheet, 'D8')).toContain('CRI-Costa-Rica');
    expect(cell(sheet, 'E8')).toContain('Almuerzo Eq. Fem');
    expect(cell(sheet, 'K8')).toContain('Costa Rican Colon');
    expect(cell(sheet, 'L8')).toContain('<v>5000</v>');
    expect(cell(sheet, 'M8')).toBe(
      `<c r="M8" s="${/s="(\d+)"/.exec(cell(sheet, 'M8'))?.[1]}"><v>0.002</v></c>`,
    );
    expect(cell(sheet, 'N8')).toMatch(/<f>.*<\/f><v>10<\/v>/);
    expect(cell(sheet, 'Q8')).toContain('Soda &amp; &lt;Co&gt;');
    // Fila 9: USD → H, M = 1 conservando la fórmula
    expect(cell(sheet, 'H9')).toContain('<v>12.4</v>');
    expect(cell(sheet, 'M9')).toMatch(/<f>.*<\/f><v>1<\/v>/);
    // Fila 10: EUR → I; recibo no numérico como texto
    expect(cell(sheet, 'I10')).toContain('<v>20</v>');
    expect(cell(sheet, 'C10')).toContain('A-7');
    // Fondos
    expect(cell(sheet, 'H89')).toContain('<v>-2.5</v>');
    expect(cell(sheet, 'H90')).toContain('<v>100</v>');
    expect(cell(sheet, 'B90')).toContain('ITF 01/11/2026: 100.00 USD');
  });

  it('valores en caché coherentes con el saldo de la app', () => {
    const expUsd = 10 + 12.4 + 22;
    expect(wb.expTotal).toBeCloseTo(expUsd, 9);
    expect(wb.balance).toBeCloseTo(-2.5 + 100 - expUsd, 9);
    expect(cell(sheet, 'N100')).toContain(`<v>${wb.balance}</v>`);
    expect(cell(sheet, 'N86')).toContain(`<v>${wb.expTotal}</v>`);
  });

  it('más de 78 gastos en un formulario: error', () => {
    const many = Array.from({ length: 79 }, (_, i) => toItf(validInvoice(i + 1))!);
    expect(() => buildItfWorkbook(TEMPLATE, tour, many, [], null)).toThrow(/78/);
  });

  it('la plantilla publicada no trae la lista de entrenadores', () => {
    expect(readCoaches(TEMPLATE)).toEqual([]);
  });

  it('fecha de Excel', () => {
    expect(excelSerial('1900-03-01')).toBe(61);
    expect(excelSerial('2026-01-01')).toBe(46023);
  });
});

describe('casos adicionales del formulario', () => {
  /** Plantilla «original» sintética con un entrenador en AA9:AC9 (para probar la lista local). */
  const withCoach = (): Uint8Array => {
    const ents = readZip(TEMPLATE);
    const enc = new TextEncoder();
    return writeZip(
      ents.map((e) => {
        if (e.name !== 'xl/worksheets/sheet1.xml') return e;
        const x = entryText(e).replace(
          /(<row r="9"[^>]*>)/,
          '$1<c r="AA9" t="inlineStr"><is><t>Ana Prueba</t></is></c><c r="AB9" t="inlineStr"><is><t>1BADV999</t></is></c><c r="AC9" t="inlineStr"><is><t>AP</t></is></c>',
        );
        return { name: e.name, data: enc.encode(x) };
      }),
    );
  };

  it('con la plantilla original del usuario, completa el código del entrenador', () => {
    const tpl = withCoach();
    const coaches = readCoaches(tpl);
    expect(coaches).toEqual([['Ana Prueba', '1BADV999', 'AP']]);
    const wb = buildItfWorkbook(
      tpl,
      { ...tour, coach: 'ana prueba', claimNo: 'X-12' },
      [],
      [],
      null,
      coaches,
    );
    const s = entryText(readZip(wb.bytes).find((e) => e.name === 'xl/worksheets/sheet1.xml')!);
    expect(cell(s, 'C4')).toContain('Ana Prueba');
    expect(cell(s, 'F4')).toContain('<v>1BADV999</v>');
    expect(cell(s, 'C5')).toContain('<v>AP</v>');
    expect(cell(s, 'J4')).toContain('X-12');
  });

  it('libras, fondos en otra moneda, consolidados y Balance B/F', () => {
    const gbp = toItf(validInvoice(1, { currency: 'GBP', total: 10, rate: rateFromInput(1.25, 'usdPerLocal')!, country: 'GBR' }))!;
    const f = [
      fund({ kind: 'itf', amount: 25000, currency: 'CRC', rate: rateFromInput(500, 'localPerUsd')! }),
      fund({ kind: 'returned', amount: 5 }),
      fund({ kind: 'returned', amount: 3 }),
    ];
    const wb = buildItfWorkbook(TEMPLATE, { ...tour, claimNo: '' }, [gbp], f, { from: 1, usd: 40 });
    const s = entryText(readZip(wb.bytes).find((e) => e.name === 'xl/worksheets/sheet1.xml')!);
    expect(cell(s, 'J8')).toContain('<v>10</v>');
    expect(cell(s, 'K90')).toContain('Costa Rican Colon');
    expect(cell(s, 'L90')).toContain('<v>25000</v>');
    expect(cell(s, 'H96')).toContain('<v>8</v>'); // devoluciones consolidadas
    expect(cell(s, 'H89')).toContain('<v>40</v>'); // Balance B/F
    expect(wb.balance).toBeCloseTo(40 + 50 - 12.5 - 8, 9);
    expect(wb.sub).toBeCloseTo(40 + 50 - 8, 9);
  }); // prettier-ignore

  it('errores claros del editor de celdas', () => {
    const sh = new SheetXml('<sheetData><row r="1"><c r="A1"><v>1</v></c></row></sheetData>');
    expect(() => sh.num('Z99', 1)).toThrow(/Z99/);
    expect(() => sh.cached('A1', 2)).toThrow(/fórmula/);
    expect(() => sh.num('A1', NaN)).toThrow(/inválido/);
    sh.cached.bind(sh);
    expect(sh.has('A1')).toBe(true);
  });
});

describe('paquete de liquidación', () => {
  it('varios formularios sin paquete: ZIP solo con los Excel', async () => {
    const inv = Array.from({ length: 80 }, (_, i) => validInvoice(i + 1));
    const P = exportPlan(inv, [], { from: '', to: '', multi: true });
    const res = await buildItfOutput(TEMPLATE, tour, P, { zip: false });
    expect(res.name).toBe('Liquidacion_Gira_Demo_NOVEMBER-26_formularios.zip');
    expect(readZip(res.bytes).map((e) => e.name)).toHaveLength(2);
  });

  it('si el saldo del Excel no coincide con el del sistema, no exporta', async () => {
    const P = exportPlan([validInvoice(1)], [], { from: '', to: '', multi: false });
    await expect(
      buildItfOutput(
        TEMPLATE,
        tour,
        { ...P, totals: { ...P.totals, final: P.totals.final + 1 } },
        { zip: false },
      ),
    ).rejects.toThrow(/no coincide/);
    await expect(
      buildItfOutput(TEMPLATE, tour, { ...P, forms: [] }, { zip: false }),
    ).rejects.toThrow(/No hay datos/);
  });

  it('CSV con las dos formas de ingresar el tipo y paquete sin fondos ni comprobantes', async () => {
    const f = [
      fund({
        kind: 'other',
        amount: 25000,
        currency: 'CRC',
        rate: rateFromInput(500, 'localPerUsd')!,
      }),
      fund({
        kind: 'other',
        amount: 10,
        currency: 'EUR',
        rate: rateFromInput(1.1, 'usdPerLocal')!,
      }),
    ];
    const csv = fundsCsv(exportPlan([], f, { from: '', to: '', multi: false }));
    expect(csv).toContain('"moneda local por 1 USD"');
    expect(csv).toContain('"USD por 1 unidad"');
    const P = exportPlan([validInvoice(1)], [], { from: '', to: '', multi: false });
    const res = await buildItfOutput(TEMPLATE, tour, P, { zip: true });
    expect(readZip(res.bytes).map((e) => e.name)).toEqual([
      'Liquidacion_Gira_Demo_NOVEMBER-26.xlsx',
      'LEEME.txt',
    ]);
    expect(
      receiptNames(
        P.exps,
        () => undefined,
        () => 'jpg',
      ),
    ).toEqual([]);
  });

  it('LEEME con comprobantes pendientes y consolidaciones', () => {
    const P = exportPlan(
      [validInvoice(1, { fileIds: [] })],
      [fund({ kind: 'itf', amount: 1 }), fund({ kind: 'itf', amount: 2 })],
      { from: '', to: '', multi: false },
    );
    const txt = readme(tour, P, [], [], new Date('2026-12-01T10:00:00'));
    expect(txt).toContain('Comprobantes pendientes: 1');
    expect(txt).toContain('Consolidaciones:');
    expect(txt).toContain('Saldo final');
  });

  it('comprobantes en una carpeta por día, con la fecha y la columna C, sin choques', () => {
    const d = '2026-11-14';
    const list = [
      { ...exps[0]!, date: d, receipt: '7', fileIds: ['a', 'b'] },
      { ...exps[1]!, date: d, receipt: '7', fileIds: ['c'] },
      { ...exps[2]!, date: d, receipt: 'A/7', fileIds: ['d'] },
      { ...exps[2]!, date: '2026-11-15', receipt: '7', fileIds: ['e'] },
      { ...exps[2]!, date: '', receipt: '9', fileIds: ['f'] },
    ];
    const r = receiptNames(
      list,
      () => 'image/jpeg',
      () => 'jpg',
    );
    expect(r.map((x) => x.name)).toEqual([
      `${d}/${d}_7.jpg`,
      `${d}/${d}_7_2.jpg`,
      `${d}/${d}_7_3.jpg`,
      `${d}/${d}_A_7.jpg`,
      '2026-11-15/2026-11-15_7.jpg',
      'Sin_fecha/9.jpg',
    ]);
  });

  it('CSV de fondos con BOM y totales', () => {
    const P = exportPlan([validInvoice(1)], funds, { from: '', to: '', multi: false });
    const csv = fundsCsv(P);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toContain('"Anticipo ITF"');
    expect(csv).toContain('"Saldo final USD"');
  });

  it('ZIP con Excel encadenados, comprobantes, CSV y LEEME; saldo final igual al sistema', async () => {
    const inv = Array.from({ length: 90 }, (_, i) => validInvoice(i + 1));
    const P = exportPlan(inv, funds, { from: '', to: '', multi: true });
    const res = await buildItfOutput(TEMPLATE, tour, P, {
      zip: true,
      getFile: async () => ({ type: 'image/jpeg', data: new Uint8Array([1]).buffer }),
      typeOf: () => 'image/jpeg',
      extOf: () => 'jpg',
    });
    const names = readZip(res.bytes).map((e) => e.name);
    expect(names.filter((n) => n.endsWith('.xlsx'))).toEqual([
      'Liquidacion_Gira_Demo_NOVEMBER-26_F1de2.xlsx',
      'Liquidacion_Gira_Demo_NOVEMBER-26_F2de2.xlsx',
    ]);
    const recs = names.filter((n) => n.startsWith('Comprobantes/'));
    expect(recs).toHaveLength(90);
    expect(recs.every((n) => /^Comprobantes\/(\d{4}-\d{2}-\d{2})\/\1_\d+\.jpg$/.test(n))).toBe(
      true,
    );
    expect(new Set(recs.map((n) => n.split('/')[1])).size).toBe(28);
    expect(names).toContain('Detalle_fondos.csv');
    expect(names).toContain('LEEME.txt');
    expect(res.balance).toBeCloseTo(P.totals.final, 6);
    expect(res.forms).toBe(2);
  });

  it('un solo formulario sin ZIP: el Excel directo', async () => {
    const P = exportPlan([validInvoice(1)], [], { from: '', to: '', multi: false });
    const res = await buildItfOutput(TEMPLATE, tour, P, { zip: false });
    expect(res.name).toBe('Liquidacion_Gira_Demo_NOVEMBER-26.xlsx');
    expect(res.mime).toContain('spreadsheetml');
  });
});
