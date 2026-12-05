# Changelog

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y
[versionado semántico](https://semver.org/lang/es/).

## [Sin publicar]

### Añadido

- Fase 0: esqueleto con Vite, React y TypeScript estricto; ESLint, Prettier, Husky y lint-staged.
- PWA instalable con service worker (shell sin conexión) e íconos propios.
- CSP estricta en producción (`wasm-unsafe-eval`, sin `unsafe-eval`).
- Pruebas: Vitest con umbrales de cobertura del 80 % para `parsing/`, `excel/` y `liquidation/`;
  Playwright en Chromium de escritorio y móvil, incluido el modo sin red.
- CI en GitHub Actions (auditoría, formato, lint, tipos, pruebas, build, E2E) y despliegue a
  GitHub Pages.
