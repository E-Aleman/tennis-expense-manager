import { expect, test } from '@playwright/test';
import { createTour, receiptImage, SODA } from './helpers.ts';

/** Fechas de la gira: una factura fuera del rango avisa y no se valida sin confirmar la fecha. */
test('factura fuera de las fechas de la gira: aviso y confirmación', async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto('/');
  // La soda es del 14/11/2026; la gira, del 18 al 23 de noviembre.
  await createTour(page, 'Gira con fechas', 'CRI', { start: '2026-11-18', end: '2026-11-23' });
  await page.goto('/#/giras');
  await expect(page.getByText('18/11/2026 – 23/11/2026')).toBeVisible();

  await page.goto('/#/cargar');
  await page
    .getByTestId('file-input')
    .setInputFiles([await receiptImage(page, SODA, 'soda.png', 'image/png')]);
  await expect(page.getByText('1 de 1 documentos procesados')).toBeVisible({ timeout: 90_000 });

  await page.goto('/#/bandeja');
  const editor = page.locator('section[aria-label^="Revisión de"]');
  await editor.waitFor();
  await expect(editor.getByTestId('alerts')).toContainText('fuera de la gira');
  const team = editor.getByRole('button', { name: 'Equipo femenino' });
  if (await team.isVisible()) await team.click();
  const validate = editor.getByRole('button', { name: 'Validar', exact: true });
  await expect(editor.getByText(/confirmar la fecha fuera de la gira/)).toBeVisible();
  await expect(validate).toBeDisabled();

  await editor.getByTestId('date-outside').getByRole('checkbox').check();
  await expect(validate).toBeEnabled();
  await validate.click();
  await expect(page.getByText(/validada/i).first()).toBeVisible();
});
