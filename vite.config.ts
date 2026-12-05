/// <reference types="vitest/config" />
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

// En GitHub Pages el sitio vive en /tennis-expense-manager/; en local y en pruebas, en /.
const base = process.env.PAGES_BASE ?? '/';

/**
 * CSP estricta solo en producción (el servidor de desarrollo de Vite necesita scripts en línea).
 * GitHub Pages no permite cabeceras propias, por eso va como <meta>.
 * - 'wasm-unsafe-eval': núcleo WASM de Tesseract. Nunca 'unsafe-eval'.
 * - connect-src api.anthropic.com: solo se usa si el usuario activa la IA con su propia clave.
 */
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "worker-src 'self' blob:",
  "style-src 'self'",
  "img-src 'self' blob: data:",
  "font-src 'self'",
  "connect-src 'self' https://api.anthropic.com",
  "frame-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'none'",
  "manifest-src 'self'",
].join('; ');

const cspPlugin = (): Plugin => ({
  name: 'tem-csp',
  apply: 'build',
  transformIndexHtml: () => [
    {
      tag: 'meta',
      attrs: { 'http-equiv': 'Content-Security-Policy', content: CSP },
      injectTo: 'head-prepend',
    },
  ],
});

export default defineConfig({
  base,
  define: {
    __APP_VERSION__: JSON.stringify(process.env.npm_package_version ?? '0.0.0'),
  },
  plugins: [
    cspPlugin(),
    react(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['favicon.svg', 'icons/*.png'],
      manifest: {
        name: 'Kambira · Viáticos de gira',
        short_name: 'Kambira',
        description: 'Viáticos y liquidaciones ITF de gira, sin conexión y en tu dispositivo.',
        lang: 'es',
        start_url: base,
        scope: base,
        display: 'standalone',
        orientation: 'any',
        background_color: '#f3f5f9',
        theme_color: '#0b1b2b',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'icons/icon-maskable-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        // Todo lo necesario para funcionar sin internet: app, núcleo WASM y worker de Tesseract,
        // modelos OCR spa/eng, worker y recursos de pdf.js (public/vendor, ver scripts/copy-vendor.mjs).
        globPatterns: [
          '**/*.{js,mjs,css,html,svg,png,webmanifest}',
          'vendor/**/*.{js,wasm,gz,bcmap,pfb,ttf}',
          'templates/*.xlsx',
        ],
        maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
      },
    }),
  ],
  build: {
    target: 'es2022',
    sourcemap: true,
  },
  worker: {
    format: 'es',
  },
  test: {
    environment: 'jsdom',
    include: ['tests/unit/**/*.test.{ts,tsx}'],
    setupFiles: ['tests/unit/setup.ts'],
    coverage: {
      provider: 'v8',
      include: ['src/parsing/**', 'src/excel/**', 'src/liquidation/**'],
      thresholds: {
        'src/parsing/**': { lines: 80, functions: 80, branches: 80, statements: 80 },
        'src/excel/**': { lines: 80, functions: 80, branches: 80, statements: 80 },
        'src/liquidation/**': { lines: 80, functions: 80, branches: 80, statements: 80 },
      },
    },
  },
});
