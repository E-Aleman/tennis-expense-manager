import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { entryText, readZip } from '../../src/excel/zip.ts';
import {
  createTour,
  digitalPdf,
  FARMACIA,
  HOTEL,
  PRO_SHOP,
  receiptImage,
  scannedPdf,
  SODA,
  UBER,
} from './helpers.ts';

/** Resuelve en la bandeja lo que el OCR no puede saber (equipo, tipo de gasto, total dudoso) y valida. */
async function reviewAll(page: Page) {
  await page.goto('/#/bandeja');
  for (let i = 0; i < 12; i++) {
    if (await page.getByText('Todo revisado.').isVisible()) return;
    const editor = page.locator('section[aria-label^="Revisión de"]');
    await editor.waitFor();
    const dup = editor.getByTestId('dup-box');
    if (await dup.isVisible()) {
      await dup.getByRole('button', { name: /Es la misma/ }).click();
      await page.getByText(/Fotos unidas/).waitFor();
      continue;
    }
    const team = editor.getByRole('button', { name: 'Equipo femenino' });
    if (await team.isVisible()) await team.click();
    if (
      (await editor.getByText('Tipo de gasto').isVisible()) &&
      !(await editor.locator('input[maxlength="17"]').inputValue())
    )
      await editor.getByRole('button', { name: /Otro/ }).click();
    const cands = editor.getByTestId('cands');
    if (await cands.isVisible()) await cands.getByRole('button').first().click();
    const validate = editor.getByRole('button', { name: 'Validar', exact: true });
    await expect(validate).toBeEnabled();
    await validate.click();
    await page
      .getByText(/validada$/)
      .last()
      .waitFor();
  }
  throw new Error('La bandeja no quedó vacía');
}

test.describe('facturas: carga, revisión, base y sin conexión', () => {
  test.skip(({ isMobile }) => isMobile, 'El flujo completo con OCR se prueba en escritorio');
  test.setTimeout(300_000);

  test('flujo completo con 6 documentos', async ({ page, browser, context }) => {
    page.on('dialog', (d) => void d.accept());
    const csp: string[] = [];
    page.on('console', (m) => {
      if (/Content Security Policy|Refused to/i.test(m.text())) csp.push(m.text());
    });
    await page.goto('/');
    await createTour(page, 'Gira E2E');

    const soda = await receiptImage(page, SODA, 'soda.jpg', 'image/jpeg');
    const files = [
      soda,
      await receiptImage(page, HOTEL, 'hotel.png', 'image/png'),
      await digitalPdf(browser, PRO_SHOP, 'proshop-digital.pdf'),
      await scannedPdf(
        browser,
        await receiptImage(page, UBER, 'u.png', 'image/png'),
        'uber-escaneado.pdf',
      ),
      { ...soda, name: 'soda-copia.jpg' }, // duplicado exacto (mismos bytes)
      await receiptImage(page, FARMACIA, 'farmacia.png', 'image/png'),
    ];

    await page.goto('/#/cargar');
    await page.getByTestId('file-input').setInputFiles(files);
    await expect(page.getByText('6 de 6 documentos procesados')).toBeVisible({ timeout: 240_000 });
    const rows = page.getByTestId('queue-row');
    await expect(rows).toHaveCount(6);
    await expect(rows.filter({ hasText: 'soda-copia.jpg' })).toContainText('Posible duplicado');
    await expect(rows.filter({ hasText: 'soda-copia.jpg' })).toContainText('es el mismo archivo');
    await expect(rows.filter({ hasText: 'Error' })).toHaveCount(0);

    // Revisión: unir el duplicado, completar lo que falta y validar.
    await reviewAll(page);

    // Persistencia: tras recargar, todo sigue ahí.
    await page.reload();
    await page.goto('/#/base');
    await expect(page.getByText(/5 de 5 facturas/)).toBeVisible();
    const table = page.locator('table');
    await expect(table.getByText('Validada')).toHaveCount(5);
    await expect(table.getByRole('row').filter({ hasText: 'SODA LA CANCHA' })).toContainText(
      '8,487.00',
    );
    await expect(table.getByRole('row').filter({ hasText: 'HOTEL CASA ANTIGUA' })).toContainText(
      'GTQ',
    );
    await expect(table.getByRole('row').filter({ hasText: 'Tennis Pro Shop' })).toContainText(
      '31,018.50',
    );
    await expect(page.getByTestId('currency-total')).not.toHaveCount(0);

    // Filtro por moneda: los totales nunca mezclan monedas.
    await page.locator('select[aria-label="Moneda"]').selectOption('GTQ');
    await expect(page.getByText(/1 de 5 facturas/)).toBeVisible();
    await page.getByRole('button', { name: 'Quitar filtros' }).click();

    // Exportar la base a Excel y en ZIP con los originales.
    const [xl] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: '⇩ Excel' }).click(),
    ]);
    const xents = readZip(new Uint8Array(readFileSync((await xl.path())!)));
    const sheet = entryText(xents.find((e) => e.name === 'xl/worksheets/sheet1.xml')!);
    expect(sheet).toContain('F-00001');
    expect(sheet).toContain('HOTEL CASA ANTIGUA');

    const [zp] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /ZIP con documentos/ }).click(),
    ]);
    const zents = readZip(new Uint8Array(readFileSync((await zp.path())!)));
    const docs = zents.filter((e) => e.name.startsWith('Documentos/'));
    expect(docs.length).toBe(6); // 5 facturas, una con 2 fotos (el duplicado unido)
    expect(docs.some((e) => /_CRI_SODA_LA_CANCHA_F-0000\d_2\.jpg$/.test(e.name))).toBe(true);

    // Sin conexión: la app y el OCR siguen funcionando (service worker con modelos en caché).
    await page.goto('/');
    await page.evaluate(async () => navigator.serviceWorker.ready);
    await page.reload();
    await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);
    await context.setOffline(true);
    await page.goto('/#/cargar');
    await expect(page.getByText(/Sin conexión/)).toBeVisible();
    await page
      .getByTestId('file-input')
      .setInputFiles([await receiptImage(page, UBER, 'offline.png', 'image/png')]);
    await expect(
      page.getByText('1 de 1 documentos procesados').or(page.getByText(/documentos procesados/)),
    ).toBeVisible();
    const off = page.getByTestId('queue-row').filter({ hasText: 'offline.png' });
    await expect(off).toContainText(/F-0000\d/, { timeout: 120_000 });
    await expect(off).not.toContainText('Error');
    await expect(off).not.toContainText('sin lectura automática');
    await context.setOffline(false);

    // OCR (WASM) y pdf.js funcionan con la CSP estricta, sin violaciones.
    expect(csp).toEqual([]);
  });
});

test('móvil: la base se muestra en tarjetas', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Solo móvil');
  test.setTimeout(120_000);
  await page.goto('/');
  await createTour(page, 'Gira móvil');
  await page.goto('/#/cargar');
  await page
    .getByTestId('file-input')
    .setInputFiles([await receiptImage(page, HOTEL, 'hotel.png', 'image/png')]);
  await expect(page.getByTestId('queue-row')).toContainText('F-00001', { timeout: 90_000 });
  await page.goto('/#/base');
  // El aviso «Lista para usarse sin conexión» se cierra solo y no debe quedar tapando la lista.
  await expect(page.getByText('Lista para usarse sin conexión.')).toBeHidden({ timeout: 10_000 });
  await expect(page.locator('table')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /HOTEL CASA ANTIGUA/ })).toBeVisible();
  await page.getByRole('button', { name: /HOTEL CASA ANTIGUA/ }).click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await expect(
    page.getByRole('dialog').getByRole('img', { name: /Documento original/ }),
  ).toBeVisible();
});
