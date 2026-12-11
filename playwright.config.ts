import { defineConfig, devices } from '@playwright/test';

const PORT = 4173;

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
    // Las pruebas empiezan con un perfil sin PIN ya creado (perfiles.spec.ts prueba la creación).
    storageState: {
      cookies: [],
      origins: [
        {
          origin: `http://localhost:${PORT}`,
          localStorage: [
            {
              name: 'kambira.perfiles',
              value: JSON.stringify([
                {
                  id: 'e2e',
                  name: 'Entrenador Demo',
                  country: '',
                  db: 'tennis-expense-manager',
                  createdAt: '2026-01-01T00:00:00.000Z',
                },
              ]),
            },
            { name: 'kambira.perfil', value: 'e2e' },
          ],
        },
      ],
    },
  },
  projects: [
    { name: 'escritorio', use: { ...devices['Desktop Chrome'] } },
    { name: 'movil', use: { ...devices['Pixel 7'] } },
  ],
  // Se prueba el build de producción (con service worker y CSP), no el servidor de desarrollo.
  webServer: {
    command: `npm run build && npx vite preview --port ${PORT} --strictPort`,
    port: PORT,
    // Siempre un servidor nuevo: reutilizar uno viejo probaría un build desactualizado.
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
