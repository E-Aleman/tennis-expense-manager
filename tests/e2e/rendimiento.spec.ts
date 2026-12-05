import { expect, test } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';
import { createTour, type FilePayload } from './helpers.ts';

/**
 * Rendimiento: 20 fotos de unos 4 MB cada una (recibos SINTÉTICOS con textura de papel) más un PDF
 * dañado y un archivo vacío. La interfaz debe seguir respondiendo mientras se procesan.
 */
test('procesa 20 fotos de ~4 MB sin congelar la interfaz', async ({ page, isMobile }, testInfo) => {
  test.skip(isMobile, 'Se mide en escritorio');
  test.setTimeout(900_000);
  await page.goto('/');
  await createTour(page, 'Gira rendimiento');

  const photos: FilePayload[] = [];
  for (let i = 0; i < 20; i++) {
    const b64 = await page.evaluate(async (n) => {
      const c = document.createElement('canvas');
      c.width = 2600;
      c.height = 3600;
      const x = c.getContext('2d')!;
      const img = x.createImageData(c.width, c.height);
      // Papel con grano (hace que el JPEG pese como una foto real de celular)
      for (let p = 0; p < img.data.length; p += 4) {
        const v = 225 + Math.floor(Math.random() * 30);
        img.data[p] = v;
        img.data[p + 1] = v - 3;
        img.data[p + 2] = v - 10;
        img.data[p + 3] = 255;
      }
      x.putImageData(img, 0, 0);
      x.fillStyle = '#151515';
      x.font = '90px "Courier New", monospace';
      const lines = [
        `SUPER DEMO ${n + 1}`,
        'Fecha: 1' + (n % 9) + '/11/2026',
        `TOTAL ${(12 + n).toFixed(2)}`,
        'VISA',
      ];
      lines.forEach((l, k) => x.fillText(l, 140, 400 + k * 160));
      const blob = await new Promise<Blob>((r) => c.toBlob((b) => r(b!), 'image/jpeg', 0.97));
      const u8 = new Uint8Array(await blob.arrayBuffer());
      let s = '';
      for (let k = 0; k < u8.length; k += 0x8000)
        s += String.fromCharCode(...u8.subarray(k, k + 0x8000));
      return btoa(s);
    }, i);
    photos.push({
      name: `foto-${i + 1}.jpg`,
      mimeType: 'image/jpeg',
      buffer: Buffer.from(b64, 'base64'),
    });
  }
  const avgMb = photos.reduce((t, p) => t + p.buffer.length, 0) / photos.length / 1048576;
  console.log(`Tamaño medio por foto: ${avgMb.toFixed(1)} MB`);
  expect(avgMb).toBeGreaterThan(3);

  // Playwright no acepta más de 50 MB en memoria por envío: se escriben como archivos temporales.
  const all: FilePayload[] = [
    ...photos,
    {
      name: 'danado.pdf',
      mimeType: 'application/pdf',
      buffer: Buffer.from('%PDF-1.4\nesto no es un PDF válido'),
    },
    { name: 'vacio.jpg', mimeType: 'image/jpeg', buffer: Buffer.alloc(0) },
  ];
  mkdirSync(testInfo.outputPath(), { recursive: true });
  const files = all.map((f) => {
    const p = testInfo.outputPath(f.name);
    writeFileSync(p, f.buffer);
    return p;
  });

  await page.goto('/#/cargar');
  // Sonda: el mayor intervalo entre cuadros mientras se procesa (si la interfaz se congela, crece).
  await page.evaluate(() => {
    const w = window as unknown as { __maxGap: number; __probe: boolean };
    w.__maxGap = 0;
    w.__probe = true;
    let last = performance.now();
    const tick = (t: number) => {
      w.__maxGap = Math.max(w.__maxGap, t - last);
      last = t;
      if (w.__probe) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  });
  const t0 = Date.now();
  await page.getByTestId('file-input').setInputFiles(files);

  // Mientras procesa, la navegación responde rápido.
  await page
    .getByText(/Procesando/)
    .first()
    .waitFor({ timeout: 60_000 });
  for (const view of ['Base', 'Bandeja', 'Cargar']) {
    const s = Date.now();
    await page
      .getByRole('navigation', { name: 'Secciones' })
      .getByRole('link', { name: new RegExp(`^${view}`) })
      .click();
    await expect(page.locator('main h1')).toBeVisible();
    expect(Date.now() - s, `navegar a ${view}`).toBeLessThan(1500);
  }

  await expect(page.getByText('22 de 22 documentos procesados')).toBeVisible({ timeout: 840_000 });
  const total = (Date.now() - t0) / 1000;
  const maxGap = await page.evaluate(() => (window as unknown as { __maxGap: number }).__maxGap);
  console.log(
    `22 documentos en ${total.toFixed(0)} s · mayor pausa de la interfaz: ${maxGap.toFixed(0)} ms`,
  );
  expect(maxGap).toBeLessThan(500);

  const rows = page.getByTestId('queue-row');
  await expect(rows.filter({ hasText: /^foto-/ }).filter({ hasText: 'Error' })).toHaveCount(0);
  await expect(rows.filter({ hasText: 'danado.pdf' })).toContainText('sin lectura automática');
  await expect(rows.filter({ hasText: 'vacio.jpg' })).toContainText('El archivo está vacío');
});
