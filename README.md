# Tennis Expense Manager

Gestor de viáticos y liquidaciones ITF para entrenadores de tenis en gira. Lee facturas con OCR en
el propio dispositivo, organiza los gastos por gira y genera el formulario oficial de la ITF
(«DEV Officers Expense Form») con los saldos cuadrados.

> **Estado:** en construcción por fases. Ver [CHANGELOG.md](CHANGELOG.md).
>
> **App:** https://kambira.app

## Principios

- **Local-first y privado.** Tus datos y documentos viven solo en tu dispositivo (IndexedDB). Sin
  servidor, sin cuentas, sin analítica.
- **Funciona sin internet.** Se instala como app (PWA) en el celular o la computadora.
- **IA opcional.** La lectura con Claude (Anthropic) está apagada por defecto y solo se activa con
  tu propia clave.
- **No inventa datos.** Lo que no se lee con confianza queda vacío o marcado para revisión.
- **Moneda original.** Los totales nunca mezclan monedas; la conversión a USD ocurre solo en la
  liquidación, con el tipo de cambio que eliges.

## Desarrollo

Requisitos: Node.js 22 o superior.

```bash
npm install
npm run dev          # servidor de desarrollo
npm run lint         # ESLint
npm run typecheck    # TypeScript estricto
npm test             # pruebas unitarias (Vitest)
npm run test:e2e     # pruebas E2E (Playwright, build de producción)
npm run build        # build de producción en dist/
```

Cada push a `main` se publica automáticamente en GitHub Pages.

## Estructura

```
src/
  domain/       tipos, categorías y reglas
  parsing/      lectura estructurada de facturas
  ocr/          OCR en Web Worker y PDF
  storage/      base de datos local, respaldo y migraciones
  excel/        ZIP y edición de la plantilla ITF
  liquidation/  tipos de cambio, fondos y multiformulario
  ai/           cliente opcional de Claude
  ui/           vistas y componentes
tests/          unit/, e2e/, fixtures/ (solo facturas sintéticas)
```

## Privacidad

Este repositorio nunca debe contener facturas reales, respaldos ni datos personales. La carpeta
`legacy/` (prototipo y muestras) está excluida en `.gitignore`.

## Licencia

[MIT](LICENSE).
