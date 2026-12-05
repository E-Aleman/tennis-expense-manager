import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { createTour, HOTEL, receiptImage } from './helpers.ts';

const VIEWS = [
  'inicio',
  'cargar',
  'bandeja',
  'base',
  'tasas',
  'fondos',
  'exportar',
  'giras',
  'respaldo',
  'ajustes',
];

test('accesibilidad (WCAG 2 A/AA) en todas las vistas, con datos', async ({ page, isMobile }) => {
  test.setTimeout(180_000);
  await page.goto('/');
  await createTour(page, 'Gira accesible');
  await page.goto('/#/cargar');
  await page
    .getByTestId('file-input')
    .setInputFiles([await receiptImage(page, HOTEL, 'hotel.png', 'image/png')]);
  await expect(page.getByTestId('queue-row')).toContainText('F-00001', { timeout: 90_000 });

  const problems: string[] = [];
  const check = async (where: string) => {
    await page.waitForTimeout(300);
    const r = await new AxeBuilder({ page })
      .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
      .analyze();
    expect(r.passes.length, `${where}: axe no analizó nada`).toBeGreaterThan(10);
    for (const x of r.violations)
      problems.push(
        `${where}: ${x.id} (${x.impact}) — ${x.nodes
          .slice(0, 3)
          .map((n) => n.target.join(' '))
          .join(' | ')}`,
      );
  };
  for (const v of VIEWS) {
    await page.goto(`/#/${v}`);
    await page.locator('main h1').first().waitFor();
    await check(v);
  }
  // Diálogos abiertos
  const dialogs: [string, string, RegExp][] = [
    ['giras', 'giras', /Nueva gira/],
    ['fondos', 'fondos', /Registrar fondos/],
    ['tasas', 'tasas', /Nuevo tipo/],
  ];
  for (const [name, view, button] of dialogs) {
    await page.goto(`/#/${view}`);
    await page.getByRole('button', { name: button }).click();
    await page.getByRole('dialog').waitFor();
    await check(`diálogo ${name}`);
    await page.keyboard.press('Escape');
  }
  await page.goto('/#/base');
  // En el celular la base se muestra en tarjetas; en escritorio, en tabla.
  await (
    isMobile
      ? page.getByRole('button', { name: /HOTEL CASA ANTIGUA/ })
      : page.getByRole('row').filter({ hasText: 'F-00001' })
  ).click();
  await page.getByRole('dialog').waitFor();
  await check('diálogo factura');
  expect(problems, problems.join('\n')).toEqual([]);
});

test('navegación con teclado: saltar al contenido y abrir una sección', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'Teclado en escritorio');
  await page.goto('/');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Saltar al contenido' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('#main')).toBeFocused();
  await page.getByRole('link', { name: 'Giras' }).focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Giras');
  await page.getByRole('button', { name: /Nueva gira/ }).press('Enter');
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
});
