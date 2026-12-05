import { expect, test, type Page } from '@playwright/test';
import { createTour, HOTEL, receiptImage, SODA } from './helpers.ts';

/**
 * Calidad en el celular (proyecto «movil»): ninguna pantalla debe
 * - mover recuadros mientras carga (CLS),
 * - salirse por los lados,
 * - tener botones o campos más bajos de 40 px,
 * - tener campos con letra menor a 16 px (iPhone haría zoom en toda la página).
 */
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

async function measure(page: Page) {
  const cls = await page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        let total = 0;
        new PerformanceObserver((list) => {
          for (const e of list.getEntries() as (PerformanceEntry & {
            value: number;
            hadRecentInput: boolean;
          })[])
            if (!e.hadRecentInput) total += e.value;
        }).observe({ type: 'layout-shift', buffered: true });
        setTimeout(() => resolve(total), 1200);
      }),
  );
  const layout = await page.evaluate(() => {
    const visible = (el: Element) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && getComputedStyle(el).visibility !== 'hidden';
    };
    const small = [
      ...document.querySelectorAll<HTMLElement>('button, a[href], input, select, textarea'),
    ]
      .filter(
        (el) =>
          visible(el) && !el.matches('a[href="#main"], input[type=checkbox], input[type=radio]'),
      )
      .filter((el) => !(el.tagName === 'A' && getComputedStyle(el).display === 'inline'))
      .filter((el) => el.getBoundingClientRect().height < 40)
      .map(
        (el) =>
          `${el.tagName.toLowerCase()} «${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 25)}»`,
      );
    const smallFont = [...document.querySelectorAll<HTMLElement>('input, select, textarea')]
      .filter((el) => visible(el) && !el.matches('input[type=checkbox], input[type=radio]'))
      .filter((el) => parseFloat(getComputedStyle(el).fontSize) < 16)
      .map((el) => el.outerHTML.slice(0, 60));
    return { overflow: document.documentElement.scrollWidth - window.innerWidth, small, smallFont };
  });
  return { cls, ...layout };
}

for (const width of [375, 412]) {
  test.describe(`celular de ${width} px`, () => {
    test.use({ viewport: { width, height: width === 375 ? 667 : 915 } });
    test('nada se mueve, nada se sale de la pantalla y todo se toca con comodidad', async ({
      page,
      isMobile,
    }) => {
      test.skip(!isMobile, 'Solo en el proyecto móvil');
      test.setTimeout(180_000);
      page.on('dialog', (d) => void d.accept());
      await page.goto('/');
      await createTour(page, 'Gira COSAT 2026');
      await page.goto('/#/cargar');
      await page
        .getByTestId('file-input')
        .setInputFiles([
          await receiptImage(page, SODA, 'soda.png', 'image/png'),
          await receiptImage(page, HOTEL, 'hotel.png', 'image/png'),
        ]);
      await expect(page.getByText('2 de 2 documentos procesados')).toBeVisible({
        timeout: 120_000,
      });

      const problems: string[] = [];
      for (const v of VIEWS) {
        await page.goto(`/#/${v}`);
        await page.reload(); // carga en frío: los datos aparecen y nada debe saltar
        await page.locator('main h1').first().waitFor();
        const m = await measure(page);
        if (m.cls > 0.05)
          problems.push(`${v}: los recuadros se movieron al cargar (CLS ${m.cls.toFixed(3)})`);
        if (m.overflow > 0) problems.push(`${v}: algo se sale ${m.overflow}px por el costado`);
        for (const s of m.small) problems.push(`${v}: muy pequeño para el dedo: ${s}`);
        for (const s of m.smallFont)
          problems.push(`${v}: letra < 16 px en un campo (zoom en iPhone): ${s}`);
      }

      // Con un diálogo abierto, la página de fondo no se desplaza.
      await page.goto('/#/base');
      await page.getByRole('button', { name: /HOTEL CASA ANTIGUA/ }).click();
      await page.getByRole('dialog').waitFor();
      expect(await page.evaluate(() => getComputedStyle(document.body).overflow)).toBe('hidden');
      const before = await page.evaluate(() => window.scrollY);
      await page.mouse.wheel(0, 3000);
      await page.waitForTimeout(300);
      expect(await page.evaluate(() => window.scrollY)).toBe(before);
      // La foto a 100 % entra completa en su recuadro (sin desplazamiento interno).
      const fits = await page.getByRole('img', { name: /Documento original/ }).evaluate((img) => {
        const stage = img.parentElement!;
        return (
          stage.scrollHeight <= stage.clientHeight + 1 && stage.scrollWidth <= stage.clientWidth + 1
        );
      });
      expect(fits).toBe(true);
      expect(problems, problems.join('\n')).toEqual([]);
    });
  });
}
