import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { writeZip } from '../../src/excel/zip.ts';
import { createTour, receiptImage, reviewAll, SODA } from './helpers.ts';

test.describe('respaldo, restauración y migración', () => {
  test.skip(({ isMobile }) => isMobile, 'Se prueba en escritorio');
  test.setTimeout(240_000);

  test('respaldo → borrar → restaurar deja todo igual, incluido el documento original', async ({ page }) => {
    page.on('dialog', (d) => void d.accept());
    await page.goto('/');
    await createTour(page, 'Gira respaldo');
    await page.goto('/#/cargar');
    const soda = await receiptImage(page, SODA, 'soda.png', 'image/png');
    await page.getByTestId('file-input').setInputFiles([soda]);
    await expect(page.getByText('1 de 1 documentos procesados')).toBeVisible({ timeout: 90_000 });
    await reviewAll(page);

    // Recordatorio de respaldo en Inicio
    await page.goto('/#/inicio');
    await expect(page.getByTestId('backup-reminder')).toBeVisible();

    await page.goto('/#/respaldo');
    const [dl] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /Descargar respaldo/ }).click(),
    ]);
    const zip = readFileSync((await dl.path())!);
    await expect(page.getByTestId('last-backup')).not.toContainText('nunca');

    // Borrar la gira (con sus facturas y documentos)
    await page.goto('/#/giras');
    await page.getByRole('button', { name: 'Editar' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Eliminar gira' }).click();
    await expect(page.getByText('Gira eliminada')).toBeVisible();
    await page.goto('/#/base');
    await expect(page.getByText(/0 de 0 facturas/)).toBeVisible();

    // Restaurar con vista previa
    await page.goto('/#/respaldo');
    await page.getByTestId('restore-input').setInputFiles({ name: dl.suggestedFilename(), mimeType: 'application/zip', buffer: zip });
    const prev = page.getByTestId('restore-preview');
    await expect(prev.getByRole('row').filter({ hasText: 'Facturas' })).toContainText('1');
    await page.getByRole('dialog').getByRole('button', { name: 'Restaurar' }).click();
    await expect(page.getByText('Respaldo restaurado')).toBeVisible();

    await page.goto('/#/base');
    await expect(page.locator('table').getByRole('row').filter({ hasText: 'SODA LA CANCHA' })).toContainText('8,487.00');
    await page.locator('table').getByRole('row').filter({ hasText: 'SODA LA CANCHA' }).click();
    await expect(page.getByRole('dialog').getByRole('img', { name: /Documento original/ })).toBeVisible();
  }); // prettier-ignore

  test('importar un respaldo de la versión anterior y adjuntar un comprobante', async ({ page }) => {
    await page.goto('/');
    const img = await receiptImage(page, SODA, 'soda.jpg', 'image/jpeg');
    const legacy = {
      app: 'Liquidacion_Gira', version: 1, exportedAt: '2026-11-30T10:00:00Z',
      tours: [{ id: 't1', name: 'Gira del prototipo', coach: 'Entrenador Demo', period: 'NOVEMBER-26', claimNo: '', defaultCountry: 'CRI-Costa-Rica', team: '', createdAt: '2026-11-01' }],
      expenses: [
        { id: 'e1', tourId: 't1', docId: 'F-00003', date: '2026-11-14', receipt: '1', country: 'CRI-Costa-Rica', concept: 'Almuerzo', currency: 'Costa Rican Colon', amount: 8487, rate: { usdPerUnit: 0.002, mode: 'localPerUsd', input: 500 }, fileId: 'fa', review: false, merchant: 'SODA LA CANCHA', createdAt: '2026-11-14T10:00:00Z' },
        { id: 'e2', tourId: 't1', date: '2026-11-15', receipt: '2', country: 'CRI-Costa-Rica', concept: 'Taxi', currency: 'US Dollar', amount: 12.4, rate: { usdPerUnit: 1, mode: 'localPerUsd', input: 1 }, review: true, createdAt: '2026-11-15T10:00:00Z' },
      ],
      funds: [{ id: 'u1', tourId: 't1', kind: 'itf', date: '2026-11-01', currency: 'US Dollar', amount: 100, rate: { usdPerUnit: 1, mode: 'localPerUsd', input: 1 } }],
      rates: [], files: [{ id: 'fa', name: 'soda.jpg', type: 'image/jpeg', size: img.buffer.length, path: 'files/fa.jpg' }],
    }; // prettier-ignore
    const zip = writeZip([
      { name: 'data.json', data: new TextEncoder().encode(JSON.stringify(legacy)) },
      { name: 'files/fa.jpg', data: new Uint8Array(img.buffer), store: true },
    ]);
    await page.goto('/#/respaldo');
    await page.getByTestId('restore-input').setInputFiles({ name: 'Respaldo_Liquidacion_Gira.zip', mimeType: 'application/zip', buffer: Buffer.from(zip) });
    await expect(page.getByRole('dialog')).toContainText('Importar desde la versión anterior');
    await page.getByRole('dialog').getByRole('button', { name: 'Importar' }).click();
    await expect(page.getByText('Datos de la versión anterior importados')).toBeVisible();

    await page.goto('/#/base');
    const rows = page.locator('table').getByRole('row');
    await expect(rows.filter({ hasText: 'F-00003' })).toContainText('CRC');
    await expect(rows.filter({ hasText: 'F-00003' })).toContainText('Validada');
    await expect(rows.filter({ hasText: 'F-00004' })).toContainText('Requiere revisión');

    await page.goto('/#/fondos');
    // 100 − 8487 × 0.002 = 83.026 (la factura sin validar no suma todavía)
    await expect(page.getByTestId('final-balance')).toHaveText('83.03');

    // Gasto sin documento: adjuntar el comprobante desde la bandeja
    await page.goto('/#/bandeja');
    const editor = page.locator('section[aria-label^="Revisión de"]');
    await expect(editor).toContainText('Sin documento adjunto');
    await editor.getByTestId('attach-input').setInputFiles({ name: 'taxi.png', mimeType: 'image/png', buffer: (await receiptImage(page, ['TAXI 12.40'], 't.png', 'image/png')).buffer });
    await expect(page.getByText('Documento adjuntado')).toBeVisible();
    await expect(editor.getByRole('img', { name: /Documento original: taxi\.png/ })).toBeVisible();
  }); // prettier-ignore
});
