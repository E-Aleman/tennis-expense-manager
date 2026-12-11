import { expect, test, type Page } from '@playwright/test';
import { copyFileSync, mkdirSync } from 'node:fs';
import { FARMACIA, receiptImage, reviewAll, SODA, UBER } from './helpers.ts';

/**
 * Graba el video «Cómo usar Kambira» con recibos INVENTADOS (nunca facturas reales).
 * Solo a pedido: `VIDEO=1 npx playwright test video-guia --project=escritorio`.
 * El video queda en video-guia/Kambira-como-usarla.webm (excluido de Git).
 */
test.use({
  storageState: { cookies: [], origins: [] },
  viewport: { width: 1280, height: 720 },
  video: { mode: 'on', size: { width: 1280, height: 720 } },
  launchOptions: { slowMo: 120 },
});

/** Subtítulo en pantalla (se arma con el DOM: la CSP no permite estilos en línea). */
async function say(page: Page, text: string, ms = 3200) {
  await page.evaluate((t) => {
    let el = document.getElementById('guia-sub');
    if (!el) {
      el = document.createElement('div');
      el.id = 'guia-sub';
      // Como «popover» va en la capa superior: queda por encima de los diálogos abiertos.
      el.popover = 'manual';
      Object.assign(el.style, {
        position: 'fixed',
        inset: 'auto',
        margin: '0',
        border: 'none',
        left: '50%',
        bottom: '28px',
        transform: 'translateX(-50%)',
        maxWidth: '1000px',
        padding: '14px 22px',
        borderRadius: '14px',
        background: 'rgba(12,22,38,.92)',
        color: '#fff',
        font: '600 22px/1.35 system-ui, sans-serif',
        textAlign: 'center',
        zIndex: '2147483647',
        pointerEvents: 'none',
        boxShadow: '0 8px 30px rgba(0,0,0,.35)',
      });
      document.body.appendChild(el);
    }
    el.textContent = t;
    // Volver a mostrarlo lo pone por encima de un diálogo abierto después.
    if (el.matches(':popover-open')) el.hidePopover();
    el.showPopover();
  }, text);
  await page.waitForTimeout(ms);
}

async function go(page: Page, hash: string) {
  await page.goto(`/#/${hash}`);
  await page.waitForTimeout(600);
}

test('video: cómo usar Kambira', async ({ page, isMobile }) => {
  test.skip(isMobile || !process.env.VIDEO, 'Solo a pedido, con VIDEO=1');
  test.setTimeout(600_000);
  page.on('dialog', (d) => void d.accept());

  // 1. Perfil
  await page.goto('/');
  await say(page, 'Kambira: los viáticos de tu gira, del recibo a la liquidación ITF.', 3800);
  await say(page, 'Primero crea tu perfil. Tus datos se quedan solo en este aparato.');
  await page
    .getByLabel(/Nombre del entrenador/)
    .pressSequentially('Entrenador Demo', { delay: 60 });
  await page.getByLabel('País predeterminado').selectOption('CRI');
  await say(page, 'Si otras personas usan este aparato, puedes ponerle un PIN.', 2600);
  await page.getByRole('button', { name: 'Crear perfil y entrar' }).click();
  await expect(page.getByTestId('who')).toBeVisible();

  // 2. Gira
  await say(page, 'Crea la gira: el entrenador y el país ya vienen de tu perfil.');
  await page
    .getByRole('button', { name: /Nueva gira/ })
    .first()
    .click();
  const dlg = page.getByRole('dialog');
  await dlg
    .getByLabel('Nombre de la gira')
    .pressSequentially('Gira COSAT noviembre', { delay: 50 });
  await dlg.getByLabel('Inicio de la gira').fill('2026-11-13');
  await dlg.getByLabel('Fin de la gira').fill('2026-11-22');
  await say(page, 'Con las fechas de la gira, la app detecta facturas fuera de rango.', 2800);
  await dlg.getByRole('button', { name: 'Guardar gira' }).click();
  await page.getByText('Gira creada').waitFor();

  // 3. Cargar
  await go(page, 'cargar');
  await say(page, 'En «Cargar» toma fotos o elige varios archivos a la vez: JPG, PNG o PDF.');
  await page
    .getByTestId('file-input')
    .setInputFiles([
      await receiptImage(page, SODA, 'soda.png', 'image/png'),
      await receiptImage(page, UBER, 'uber.png', 'image/png'),
      await receiptImage(page, FARMACIA, 'farmacia.png', 'image/png'),
    ]);
  await say(page, 'Cada factura se lee en el propio aparato, sin internet.', 1500);
  await expect(page.getByText('3 de 3 documentos procesados')).toBeVisible({ timeout: 180_000 });
  await say(page, 'Listo: fecha, total, moneda y tipo de gasto leídos automáticamente.', 2600);

  // 4. Bandeja
  await go(page, 'bandeja');
  await say(
    page,
    'En «Bandeja» revisas cada factura con la foto al lado. Lo dudoso sale resaltado.',
    4200,
  );
  await say(page, 'Corrige lo necesario y toca «Validar».', 2200);
  await reviewAll(page);
  await say(page, 'Todo revisado.', 1800);

  // 5. Tipos de cambio
  await go(page, 'tasas');
  await say(page, 'En «Tipos de cambio» registras el de tu banco o casa de cambio.');
  await page.getByRole('button', { name: '＋ Nuevo tipo' }).click();
  const r = page.getByRole('dialog');
  await r.getByLabel('Moneda').selectOption('CRC');
  await r.getByLabel('Fecha').fill('2026-11-13');
  await r.getByLabel('Tipo de cambio (CRC por 1 USD)').pressSequentially('500', { delay: 120 });
  await say(page, 'Puedes escribirlo como «colones por 1 USD» o «USD por 1 colón».', 2600);
  await r.getByRole('button', { name: 'Guardar tipo de cambio' }).click();
  await page.getByRole('button', { name: 'Aplicar la opción más favorable a todas' }).click();
  await say(page, 'La app te ofrece primero la opción más favorable para ti.', 2600);

  // 6. Fondos
  await go(page, 'fondos');
  await say(page, 'En «Fondos» registras los anticipos de la ITF y otros ingresos.');
  await page.getByRole('button', { name: '＋ Registrar fondos' }).click();
  const f = page.getByRole('dialog');
  await f.getByLabel('Monto original').pressSequentially('100', { delay: 120 });
  await f.getByRole('button', { name: 'Guardar movimiento' }).click();
  await say(
    page,
    'Ves al instante el saldo final: si debes devolver o te deben un reembolso.',
    3600,
  );

  // 7. Exportar
  await go(page, 'exportar');
  await say(
    page,
    'En «Exportar» se llena el formulario oficial de la ITF con los saldos cuadrados.',
    3800,
  );
  await page.getByTestId('x-folders').scrollIntoViewIfNeeded();
  await say(page, 'El paquete ZIP trae el Excel y los comprobantes en una carpeta por día.', 3600);
  await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /Paquete de liquidación/ }).click(),
  ]);
  await say(page, 'Ese ZIP es el que envías con tu liquidación.', 2400);

  // 8. Respaldo y perfiles
  await go(page, 'respaldo');
  await say(page, 'Descarga un respaldo con frecuencia y guárdalo fuera del teléfono.', 3200);
  await go(page, 'ajustes');
  await say(page, 'En «Ajustes» cambias tu nombre, tu país o tu PIN.', 2800);
  await page.getByRole('button', { name: 'Cambiar perfil' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('¿Quién eres?');
  await say(page, 'Otro entrenador puede crear su perfil aquí: cada uno ve solo sus datos.', 3600);
  await say(
    page,
    'kambira.app · Funciona sin internet · Tus facturas no salen de tu aparato.',
    3800,
  );

  const path = await page.video()?.path();
  await page.close();
  if (path) {
    mkdirSync('video-guia', { recursive: true });
    copyFileSync(path, 'video-guia/Kambira-como-usarla.webm');
  }
});
