import { expect, test, type Page } from '@playwright/test';

// Sin perfiles: como un aparato nuevo.
test.use({ storageState: { cookies: [], origins: [] } });

async function newTourNamed(page: Page, name: string) {
  await page
    .getByRole('button', { name: /Nueva gira/ })
    .first()
    .click();
  const dlg = page.getByRole('dialog');
  await dlg.getByLabel('Nombre de la gira').fill(name);
  await dlg.getByRole('button', { name: 'Guardar gira' }).click();
  await expect(page.getByText('Gira creada')).toBeVisible();
}

test('perfiles: cada entrenador ve solo sus giras; el PIN protege el perfil', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Crea tu perfil');
  await page.getByLabel(/Nombre del entrenador/).fill('Ana Mora');
  await page.getByLabel('País predeterminado').selectOption('CRI');
  await page.getByRole('button', { name: 'Crear perfil y entrar' }).click();
  await expect(page.getByTestId('who')).toContainText('Ana Mora');

  // La gira nueva lleva el nombre y el país del perfil.
  await page
    .getByRole('button', { name: /Nueva gira/ })
    .first()
    .click();
  const dlg = page.getByRole('dialog');
  await expect(dlg.getByLabel(/Entrenador/)).toHaveValue('Ana Mora');
  await expect(dlg.getByLabel('País predeterminado')).toHaveValue('CRI');
  await dlg.getByLabel('Nombre de la gira').fill('Gira de Ana');
  await dlg.getByRole('button', { name: 'Guardar gira' }).click();
  await expect(page.getByText('Gira creada')).toBeVisible();

  // Segundo entrenador con PIN en el mismo aparato.
  await page.getByRole('button', { name: 'Cambiar perfil' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('¿Quién eres?');
  await page.getByRole('button', { name: '＋ Nuevo perfil' }).click();
  await page.getByLabel(/Nombre del entrenador/).fill('Luis Soto');
  await page.getByLabel(/^PIN/).fill('4321');
  await page.getByLabel('Repite el PIN').fill('4321');
  await page.getByRole('button', { name: 'Crear perfil' }).click();
  await expect(page.getByTestId('who')).toContainText('Luis Soto');
  // No ve la gira de Ana.
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Bienvenido');
  await newTourNamed(page, 'Gira de Luis');
  await page.goto('/#/giras');
  await expect(page.locator('#main').getByText('Gira de Luis')).toBeVisible();
  await expect(page.locator('#main').getByText('Gira de Ana')).toHaveCount(0);

  // Volver a Luis pide PIN; uno incorrecto no entra.
  await page.getByRole('button', { name: 'Cambiar perfil' }).click();
  await page.getByRole('button', { name: /Luis Soto/ }).click();
  await page.getByLabel('PIN').fill('0000');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByRole('alert')).toHaveText('PIN incorrecto.');
  await page.getByLabel('PIN').fill('4321');
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page.getByTestId('who')).toContainText('Luis Soto');

  // Ana entra sin PIN y sigue viendo solo su gira.
  await page.getByRole('button', { name: 'Cambiar perfil' }).click();
  await page.getByRole('button', { name: /Ana Mora/ }).click();
  await page.goto('/#/giras');
  await expect(page.locator('#main').getByText('Gira de Ana')).toBeVisible();
  await expect(page.locator('#main').getByText('Gira de Luis')).toHaveCount(0);
});
