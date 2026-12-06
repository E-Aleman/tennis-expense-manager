import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { entryText, readZip } from '../../src/excel/zip.ts';
import { createTour, receiptImage, reviewAll, SODA, UBER } from './helpers.ts';

test('liquidación ITF: tipos de cambio, fondos y exportación a la plantilla', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'El flujo completo se prueba en escritorio');
  test.setTimeout(240_000);
  page.on('dialog', (d) => void d.accept());

  await page.goto('/');
  await createTour(page, 'Gira Liquidación');
  await page.goto('/#/cargar');
  await page
    .getByTestId('file-input')
    .setInputFiles([
      await receiptImage(page, SODA, 'soda.png', 'image/png'),
      await receiptImage(page, UBER, 'uber.png', 'image/png'),
    ]);
  await expect(page.getByText('2 de 2 documentos procesados')).toBeVisible({ timeout: 120_000 });
  await reviewAll(page);

  // Sin tipo de cambio para los colones: la exportación se detiene (no omite el gasto).
  await page.goto('/#/exportar');
  await expect(page.getByTestId('x-incomplete')).toContainText('tipo de cambio');
  await expect(page.getByRole('button', { name: /Descargar Excel/ })).toBeDisabled();

  // Tabla de tipos de cambio: 500 CRC por 1 USD, con vista previa en los dos sentidos.
  await page.goto('/#/tasas');
  await expect(page.getByTestId('rate-pending')).toHaveCount(1);
  await page.getByRole('button', { name: '＋ Nuevo tipo' }).click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Moneda').selectOption('CRC');
  await dlg.getByLabel('Fecha').fill('2026-11-01');
  await dlg.getByLabel('Tipo de cambio (CRC por 1 USD)').fill('500');
  await expect(dlg.getByTestId('rate-preview')).toContainText('1 CRC = 0.002 USD');
  await dlg.getByRole('radio', { name: 'USD por 1 CRC' }).click();
  await expect(dlg.getByLabel('Tipo de cambio (USD por 1 CRC)')).toHaveValue('0.002');
  await dlg.getByRole('button', { name: 'Guardar tipo de cambio' }).click();
  await expect(page.getByText('Tipo de cambio guardado')).toBeVisible();
  await page.getByRole('button', { name: 'Aplicar la opción más favorable a todas' }).click();
  await expect(page.getByTestId('rate-pending')).toHaveCount(0);

  // Fondos: anticipo de 100 USD de la ITF.
  await page.goto('/#/fondos');
  await page.getByRole('button', { name: '＋ Registrar fondos' }).click();
  const f = page.getByRole('dialog');
  await f.getByLabel('Monto original').fill('100');
  await f.getByRole('button', { name: 'Guardar movimiento' }).click();
  // 100 − (8487 / 500 + 12.40) = 70.626
  await expect(page.getByTestId('final-balance')).toHaveText('70.63');
  await expect(page.getByTestId('balance-msg')).toContainText('debes 70.63 USD');

  // Exportar: el saldo del Excel coincide con el del sistema.
  await page.goto('/#/exportar');
  await expect(page.getByTestId('x-final')).toContainText('70.63 USD');
  await expect(page.getByTestId('x-match')).toContainText('✓');
  const [xl] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /Descargar Excel/ }).click(),
  ]);
  expect(xl.suggestedFilename()).toMatch(/^Liquidacion_Gira_Liquidacion_.*\.xlsx$/);
  const ents = readZip(new Uint8Array(readFileSync((await xl.path())!)));
  expect(ents.some((e) => e.name === 'xl/calcChain.xml')).toBe(false);
  const sheet = entryText(ents.find((e) => e.name === 'xl/worksheets/sheet1.xml')!);
  const n100 = /<c r="N100"[^>]*>.*?<v>([^<]+)<\/v><\/c>/.exec(sheet)?.[1];
  expect(Number(n100)).toBeCloseTo(70.626, 6);
  expect(sheet).toContain('Entrenador Demo');
  expect(sheet).toContain('Costa Rican Colon');

  const [zp] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /Paquete de liquidación/ }).click(),
  ]);
  const names = readZip(new Uint8Array(readFileSync((await zp.path())!))).map((e) => e.name);
  expect(names).toEqual(expect.arrayContaining(['Detalle_fondos.csv', 'LEEME.txt']));
  // Cada comprobante va en la carpeta de su día, con la fecha en el nombre.
  const recs = names.filter((n) => n.startsWith('Comprobantes/'));
  expect(recs).toHaveLength(2);
  for (const n of recs) expect(n).toMatch(/^Comprobantes\/(\d{4}-\d{2}-\d{2})\/\1_[12]\.png$/);
  expect(names.filter((n) => n.endsWith('.xlsx'))).toHaveLength(1);
  await expect(page.getByTestId('x-status')).toContainText('70.63 USD');
});
