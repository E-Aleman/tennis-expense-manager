import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { readZip } from '../../src/excel/zip.ts';
import { createTour, receiptImage, reviewAll, UBER } from './helpers.ts';

test('sin conexión de punta a punta: gira, carga con OCR, revisión y Excel ITF', async ({
  page,
  context,
  isMobile,
}) => {
  test.skip(isMobile, 'Se prueba en escritorio');
  test.setTimeout(240_000);
  page.on('dialog', (d) => void d.accept());

  // Primera visita con red: el service worker guarda la app, los modelos OCR y la plantilla.
  await page.goto('/');
  await page.evaluate(async () => navigator.serviceWorker.ready);
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

  await context.setOffline(true);
  await page.reload();
  await createTour(page, 'Gira sin red');
  await page.goto('/#/cargar');
  await expect(page.getByText(/Sin conexión/)).toBeVisible();
  await page
    .getByTestId('file-input')
    .setInputFiles([await receiptImage(page, UBER, 'uber.png', 'image/png')]);
  await expect(page.getByText('1 de 1 documentos procesados')).toBeVisible({ timeout: 120_000 });
  await expect(page.getByTestId('queue-row')).not.toContainText('sin lectura automática');
  await reviewAll(page);

  await page.goto('/#/exportar');
  await expect(page.getByTestId('x-final')).toContainText('-12.40 USD');
  const [xl] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /Descargar Excel/ }).click(),
  ]);
  const ents = readZip(new Uint8Array(readFileSync((await xl.path())!)));
  expect(ents.some((e) => e.name === 'xl/worksheets/sheet1.xml')).toBe(true);
  await context.setOffline(false);
});
