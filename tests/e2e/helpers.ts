import { expect, type Browser, type Page } from '@playwright/test';

/** Archivo para `setInputFiles`. */
export interface FilePayload {
  name: string;
  mimeType: string;
  buffer: Buffer;
}

/** Recibos SINTÉTICOS (inventados) para las pruebas. Nunca se usan facturas reales. */
export const SODA = [
  'SODA LA CANCHA',
  'Tel. 2200-0000',
  'Fecha: 14/11/2026 Hora: 13:05',
  '1 Casado pollo      4.500',
  '2 Refresco natural  2.400',
  'Subtotal            6.900',
  'Servicio 10%          690',
  'IVA 13%               897',
  'TOTAL               8.487',
  'Efectivo           10.000',
  'Cambio              1.513',
];
export const HOTEL = [
  'HOTEL CASA ANTIGUA',
  'Antigua Guatemala',
  'FACTURA No. A-4521',
  'Fecha de emision: 03/11/2026',
  'Habitacion doble 3 noches Q 1,350.00',
  'IVA 12%  Q 162.00',
  'Impuesto turismo 10%  Q 135.00',
  'TOTAL A PAGAR  Q 1,647.00',
  'Tarjeta de credito',
];
export const UBER = [
  'Uber',
  'Gracias por viajar',
  'Your trip November 20, 2026',
  'Total del viaje $12.40',
  'Tarifa del viaje 10.15',
  'Tarifa de reserva 1.60',
  'Peaje 0.65',
  'Pagado con Visa $12.40',
  'San Jose, Costa Rica',
];
export const PRO_SHOP = [
  'Tennis Pro Shop S.A.',
  'Factura Electronica N° 00100001010000012345',
  'Fecha de emision: 25/11/2026',
  'Encordado Luxilon 2 12,000.00 24,000.00',
  'Overgrip pack 1 6,500.00 6,500.00',
  'Subtotal 30,500.00',
  'Descuento 10% 3,050.00',
  'IVA 13% 3,568.50',
  'Total comprobante 31,018.50',
];
export const FARMACIA = [
  'FARMACIA LA SALUD',
  'Fecha: 22/11/2026 10:40',
  'Suero oral 2 x 1.500  3.000',
  'Vendas elasticas      2.750',
  'TOTAL                 5.750',
  'Tarjeta VISA          5.750',
];

/** Dibuja un recibo en un canvas y devuelve la imagen (PNG o JPEG). */
export async function receiptImage(
  page: Page,
  lines: string[],
  name: string,
  type: 'image/png' | 'image/jpeg',
): Promise<FilePayload> {
  const dataUrl = await page.evaluate(
    ({ lines, type }) => {
      const c = document.createElement('canvas');
      c.width = 900;
      c.height = 70 + lines.length * 52;
      const x = c.getContext('2d')!;
      x.fillStyle = '#fbfaf5';
      x.fillRect(0, 0, c.width, c.height);
      x.fillStyle = '#111';
      x.font = '34px "Courier New", monospace';
      lines.forEach((l, i) => x.fillText(l, 40, 60 + i * 52));
      return c.toDataURL(type, 0.92);
    },
    { lines, type },
  );
  return { name, mimeType: type, buffer: Buffer.from(dataUrl.split(',')[1]!, 'base64') };
}

/** PDF digital (con capa de texto) generado por Chromium. */
export async function digitalPdf(
  browser: Browser,
  lines: string[],
  name: string,
): Promise<FilePayload> {
  const p = await browser.newPage();
  await p.setContent(
    `<html><body style="font:16px Arial;padding:40px">${lines.map((l) => `<div>${l}</div>`).join('')}</body></html>`,
  );
  const buffer = await p.pdf({ format: 'A5' });
  await p.close();
  return { name, mimeType: 'application/pdf', buffer };
}

/** PDF «escaneado»: solo una imagen, sin texto. */
export async function scannedPdf(
  browser: Browser,
  img: FilePayload,
  name: string,
): Promise<FilePayload> {
  const p = await browser.newPage();
  await p.setContent(
    `<html><body style="margin:0"><img style="width:100%" src="data:${img.mimeType};base64,${img.buffer.toString('base64')}"></body></html>`,
  );
  const buffer = await p.pdf({ format: 'A5', printBackground: true });
  await p.close();
  return { name, mimeType: 'application/pdf', buffer };
}

export async function createTour(
  page: Page,
  name: string,
  country = 'CRI',
  dates?: { start: string; end: string },
): Promise<void> {
  await page.goto('/#/giras');
  await page.getByRole('button', { name: /Nueva gira/ }).click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Nombre de la gira').fill(name);
  await dlg.getByLabel(/Entrenador/).fill('Entrenador Demo');
  await dlg.getByLabel('País predeterminado').selectOption(country);
  if (dates) {
    await dlg.getByLabel('Inicio de la gira').fill(dates.start);
    await dlg.getByLabel('Fin de la gira').fill(dates.end);
  }
  await dlg.getByRole('button', { name: 'Guardar gira' }).click();
  await page.getByText('Gira creada').waitFor();
}

/** Resuelve en la bandeja lo que el OCR no puede saber (equipo, tipo de gasto, total dudoso) y valida. */
export async function reviewAll(page: Page) {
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
