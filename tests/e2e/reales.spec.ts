import { expect, test } from '@playwright/test';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

/**
 * Evaluación con facturas REALES del usuario. Solo corre en su computadora: las fotos y los
 * valores esperados viven en legacy/muestras/ (excluido de Git) y NUNCA se suben al repositorio.
 * Es pesada y solo corre a pedido, sola: con la variable REALES=1 y
 * `npx playwright test reales --project=escritorio`. En CI se salta sola.
 */
const DIR = 'legacy/muestras';
const EXPECTED = join(DIR, 'esperado.json');

interface Expected {
  gira: { pais: string; desde: string; hasta: string };
  facturas: Record<
    string,
    {
      fecha: string;
      hora: string | null;
      total: number;
      moneda: string;
      pais: string;
      cat: string | null;
    }
  >;
}

test('facturas reales: lectura local comparada con lo esperado', async ({ page, isMobile }) => {
  test.skip(
    isMobile || !process.env.REALES || !existsSync(EXPECTED),
    'Solo en la computadora del usuario, con legacy/muestras',
  );
  test.setTimeout(300_000);
  const exp = JSON.parse(readFileSync(EXPECTED, 'utf8')) as Expected;
  const names = Object.keys(exp.facturas);

  await page.goto('/#/giras');
  await page.getByRole('button', { name: /Nueva gira/ }).click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Nombre de la gira').fill('Gira real');
  await dlg.getByLabel(/Entrenador/).fill('Entrenador');
  await dlg.getByLabel('País predeterminado').selectOption(exp.gira.pais);
  const desde = dlg.getByLabel('Inicio de la gira');
  if (await desde.count()) {
    await desde.fill(exp.gira.desde);
    await dlg.getByLabel('Fin de la gira').fill(exp.gira.hasta);
  }
  await dlg.getByRole('button', { name: 'Guardar gira' }).click();
  await page.getByText('Gira creada').waitFor();

  await page.goto('/#/cargar');
  await page.getByTestId('file-input').setInputFiles(names.map((n) => join(DIR, n)));
  await expect(
    page.getByText(`${names.length} de ${names.length} documentos procesados`),
  ).toBeVisible({
    timeout: 280_000,
  });

  // Lee lo que quedó guardado directamente de la base local
  const saved = await page.evaluate(
    () =>
      new Promise<Record<string, unknown>[]>((resolve, reject) => {
        const open = indexedDB.open('tennis-expense-manager');
        open.onsuccess = () => {
          const db = open.result;
          const inv = db.transaction('invoices').objectStore('invoices').getAll();
          const files = db.transaction('files').objectStore('files').getAll();
          inv.onsuccess = () =>
            (files.onsuccess = () => {
              const fname = Object.fromEntries(
                (files.result as { id: string; name: string }[]).map((f) => [f.id, f.name]),
              );
              resolve(
                (inv.result as Record<string, unknown>[]).map((e) => ({
                  ...e,
                  file: fname[(e.fileIds as string[])[0] ?? ''],
                })),
              );
            });
        };
        open.onerror = () => reject(open.error);
      }),
  );

  const rows: string[] = [];
  let ok = 0;
  let total = 0;
  const texts: Record<string, string> = {};
  for (const n of names) {
    const e = exp.facturas[n]!;
    const got = saved.find((s) => s.file === n) ?? {};
    texts[n] = String(got.ocrText ?? '');
    const checks: [string, unknown, unknown][] = [
      ['fecha', got.issueDate, e.fecha],
      ['total', got.total, e.total],
      ['moneda', got.currency, e.moneda],
      ['país', got.country, e.pais],
    ];
    if (e.hora) checks.push(['hora', got.issueTime, e.hora]);
    if (e.cat) checks.push(['categoría', got.cat, e.cat]);
    const bad = checks.filter(([, g, w]) => g !== w);
    ok += checks.length - bad.length;
    total += checks.length;
    rows.push(
      `${bad.length ? '✗' : '✓'} ${n.padEnd(24)} ${bad.map(([k, g, w]) => `${k}: leyó ${JSON.stringify(g)}, esperado ${JSON.stringify(w)}`).join(' · ') || 'todo correcto'}` +
        ` · conf.total=${(got.conf as Record<string, string> | undefined)?.amount ?? '—'}`,
    );
  }
  console.log(
    `\nACIERTOS: ${ok}/${total} campos (${Math.round((ok / total) * 100)} %)\n${rows.join('\n')}`,
  );
  // Textos leídos por el OCR, solo en la computadora del usuario (para depurar el lector)
  const out = join(DIR, 'ocr');
  mkdirSync(out, { recursive: true });
  for (const [n, t] of Object.entries(texts)) writeFileSync(join(out, `${n}.txt`), t);
});
