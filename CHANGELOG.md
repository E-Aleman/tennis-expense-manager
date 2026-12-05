# Changelog

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y
[versionado semántico](https://semver.org/lang/es/).

## [Sin publicar]

### Añadido (fase 1)

- Giras: crear, editar, eliminar y cambiar la gira activa (país y equipo predeterminados).
- Carga masiva de JPG, PNG, HEIC y PDF con arrastrar y soltar, cámara, cola y estado por archivo.
  El original se guarda byte a byte con su huella SHA-256 e ID correlativo `F-00001`.
- OCR local sin internet: Tesseract (spa + eng) en Web Worker con preprocesado (umbral adaptativo)
  en otro worker y doble pasada; pdf.js para PDF digitales y escaneados. Todo servido desde el sitio.
- Parser de facturas tipado: fecha y hora internacionales, total por puntaje con verificación
  cruzada, moneda, país, comercio, nº de factura, categoría y confianza por campo.
- Duplicados por huella, nº de factura + comercio y total + fecha; «es la misma» une las fotos.
- Bandeja de revisión: documento con zoom, campos editables, baja confianza resaltada, montos
  candidatos, alertas, validar y «validar las que están listas».
- Base consolidada: buscador, filtros, agrupación, orden, totales por moneda, tarjetas en móvil y
  exportación a Excel o ZIP con los originales renombrados.
- Base local con Dexie (IndexedDB), transacciones confirmadas, almacenamiento persistente y espacio
  usado en Ajustes.

### Corregido respecto al prototipo

- Montos con punto de miles en monedas grandes (₡8.487) se leían como 8.487.
- Un supermercado que vende agua se clasificaba como «Hidratación».
- Las fechas de más de 2 años se descartaban; ahora se aceptan como dudosas.
- El aviso «Lista para usarse sin conexión» tapaba la pantalla en el celular; ahora se cierra solo.

### Añadido (fase 0)

- Fase 0: esqueleto con Vite, React y TypeScript estricto; ESLint, Prettier, Husky y lint-staged.
- PWA instalable con service worker (shell sin conexión) e íconos propios.
- CSP estricta en producción (`wasm-unsafe-eval`, sin `unsafe-eval`).
- Pruebas: Vitest con umbrales de cobertura del 80 % para `parsing/`, `excel/` y `liquidation/`;
  Playwright en Chromium de escritorio y móvil, incluido el modo sin red.
- CI en GitHub Actions (auditoría, formato, lint, tipos, pruebas, build, E2E) y despliegue a
  GitHub Pages.
