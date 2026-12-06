import { expect, test } from '@playwright/test';

test('carga el shell, navega y no viola la CSP', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));

  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Bienvenido');

  await page.getByRole('link', { name: 'Base' }).click();
  await expect(page).toHaveURL(/#\/base$/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Base consolidada');

  const csp = await page
    .locator('meta[http-equiv="Content-Security-Policy"]')
    .getAttribute('content');
  expect(csp).toContain("script-src 'self' 'wasm-unsafe-eval'");
  expect(csp).not.toContain("'unsafe-eval'");
  expect(errors).toEqual([]);
});

test('expone un manifiesto PWA válido', async ({ page, request }) => {
  await page.goto('/');
  const href = await page.locator('link[rel="manifest"]').getAttribute('href');
  if (!href) throw new Error('Falta <link rel="manifest">');
  const res = await request.get(href);
  expect(res.ok()).toBe(true);
  const m = await res.json();
  expect(m.lang).toBe('es');
  expect(m.icons.some((i: { sizes: string }) => i.sizes === '512x512')).toBe(true);
});

test('funciona sin conexión después de la primera visita', async ({ page, context }) => {
  // La primera visita descarga ~11 MB (modelos del lector): con otras pruebas en paralelo tarda más.
  test.setTimeout(120_000);
  await page.goto('/');
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  // Espera a que el service worker controle la página para servir desde la caché.
  await page.reload();
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Bienvenido');
  await expect(page.getByRole('status').filter({ hasText: 'Sin conexión' })).toBeVisible();
  await context.setOffline(false);
});
