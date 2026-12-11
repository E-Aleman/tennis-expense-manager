# Changelog

Formato basado en [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/) y
[versionado semántico](https://semver.org/lang/es/).

## [1.3.0] - 2026-12-11

### Añadido

- **Perfiles de entrenador.** La primera vez se crea el perfil (nombre, país y PIN opcional). Varios
  entrenadores pueden usar el mismo aparato: cada perfil tiene su propia base de datos local y no ve
  los datos de los demás. Las giras nuevas llevan el nombre y el país del perfil. En _Ajustes_ se
  edita el perfil, se pone o quita el PIN y se borra el perfil con sus datos. Quien ya tenía datos
  los encuentra en su primer perfil. Sigue sin servidor ni cuentas en internet; el PIN se guarda solo
  como huella (PBKDF2) y no cifra los datos.
- **Manual de uso** en `docs/MANUAL.md`.
- **Video «Cómo usar Kambira»**, grabado automáticamente con recibos inventados
  (`VIDEO=1 npx playwright test video-guia --project=escritorio`).

## [1.2.0] - 2026-12-06

### Cambiado

- **Comprobantes ordenados por día en el paquete ZIP**: `Comprobantes/` tiene una carpeta por día
  (`2026-11-14/`) y cada archivo lleva la fecha y el número de recibo de la columna C
  (`2026-11-14_7.jpg`). Los gastos sin fecha van a `Sin_fecha/`. El LEEME y la pantalla Exportar
  lo explican.

## [1.1.0] - 2026-12-06

Lectura afinada con facturas reales de gira (fotos sobre hoja cuadriculada, cuaderno o mesa) y
fechas de la gira.

### Añadido

- **Fechas de la gira** (inicio y fin, opcionales). Con ellas:
  - el lector resuelve las fechas ambiguas («11/10/2026»: 11 de octubre o 10 de noviembre) y prefiere
    la fecha que cae dentro de la gira sobre otras impresas (p. ej. la de una resolución de 2024);
  - una factura con fecha fuera de la gira muestra un aviso y no se valida hasta que confirmes que la
    fecha es correcta (un vuelo comprado antes, por ejemplo);
  - la exportación lista los gastos fuera de la gira que confirmaste;
  - el período (M4) se completa solo con el mes de inicio.
- Recorte automático del recibo dentro de la foto y ampliación antes de leerlo.
- El Salvador reconocido por su factura electrónica (NRC, «DTE-01-…») aunque no diga el país.
- Consejo en «Cargar» para fotografiar mejor las facturas.

### Corregido

- La cuadrícula de la hoja, las sombras y las marcas de agua de color ya no se leen como texto.
- Totales: «GRAN TOTAL», «TOTAL COLONES», «MONTO», «VENTA» (vouchers BAC), «TOTAL CRC30,830.00»
  (código pegado al monto); «TOTAL EN $» de referencia no compite con el total en colones; el total
  repetido (total, tarjeta, voucher) gana peso; un subtotal igual al total lo confirma; «2,70» y
  «2,700» de dos lecturas se reconocen como el mismo monto.
- «TR#» ya no se toma como lira turca (TRY) ni otros códigos que también son palabras.
- Horas con «p. m.», «12 14» sin dos puntos y 12:xx como mediodía; si dos lecturas dan horas
  distintas, la hora queda marcada como dudosa en lugar de elegir una.
- Supermercados antes que comida; «Farmacity» como farmacia; más palabras de comida.

### Notas

- Medido con 7 facturas reales del usuario (que **no** están en el repositorio): de 22/39 a 32/39
  campos correctos; 6 de 7 totales y 6 de 7 fechas. Las nuevas pruebas usan textos sintéticos con
  esos formatos (comercios, montos y números inventados).
- Pendiente: un comprobante pequeño sobre cuadrícula gris aún no se lee (queda vacío, sin inventar).

## [1.0.1] - 2026-12-05

Revisión completa en el celular (pantallas de 375 y 412 px).

### Corregido

- El selector «Gira activa» tenía letra de 15 px: en iPhone, tocarlo hacía zoom en toda la página.
  Ahora todos los campos usan 16 px.
- Botones, menú y opciones con un área de toque de al menos 40–44 px.
- Con la app instalada en un iPhone con muesca, el contenido ya no queda debajo de la muesca ni de
  la barra inferior (márgenes seguros).
- Con un diálogo abierto, la página de fondo ya no se desplaza; dentro de la foto, el desplazamiento
  no arrastra la página.
- La foto de la factura al 100 % entra completa (sin una barra de desplazamiento dentro de otra).
- Los diálogos usan la altura real visible del celular (sin la barra del navegador).
- Toques inmediatos, sin la espera del doble toque.
- Etiquetas de estado algo más grandes; el botón «Quitar filtros» alineado.

### Añadido

- Prueba automática en el celular (375 y 412 px) que falla si algo se mueve al cargar, se sale por
  el costado, es demasiado pequeño para el dedo o provocaría el zoom de iPhone.

## [1.0.0] - 2026-12-05

Primera versión estable, publicada en https://kambira.app.

### Añadido (fase 4)

- Marca **Kambira** en la app, el título y el manifiesto; versión visible en _Ajustes_.
- Pantalla de error que no deja la app en blanco (los datos siguen guardados y el menú sigue
  funcionando).
- Límite de 40 MB por archivo y aviso claro para archivos vacíos o dañados.
- Prueba de rendimiento: 20 fotos de ~4 MB más un PDF dañado y un archivo vacío, midiendo que la
  interfaz no se congele.
- Prueba de privacidad: durante todo el flujo la app no hace ninguna petición a otros dominios.
- README final en español (instalación en el celular, uso, privacidad y limitaciones).

### Añadido (fase 3)

- Respaldo completo en ZIP (datos + documentos originales byte a byte con su huella SHA-256). La
  clave de la IA nunca se incluye; la plantilla ITF propia, solo si se pide.
- Restauración con vista previa (qué se agrega, reemplaza o borra), modos «combinar» y «reemplazar»,
  en una sola transacción y verificando la huella de cada archivo.
- Migración desde el prototipo: importa su respaldo (`data.json` + `files/`), convierte monedas y
  países a códigos ISO y conserva los ID `F-00001`.
- Adjuntar y quitar documentos de una factura existente; «Nuevo gasto manual» en la bandeja.
- Lectura opcional con Claude (Anthropic): apagada por defecto, con la clave propia guardada solo en
  el dispositivo, aviso de privacidad y costo, salida estructurada y vuelta automática al OCR local
  si no hay red o la IA falla.
- Recordatorio de respaldo, aviso de poco espacio y espacio usado en la vista Respaldo.
- Accesibilidad verificada con axe (WCAG 2.1 A/AA) en todas las vistas y diálogos; navegación con
  teclado; encabezado compacto en el celular.

### Corregido (fase 3)

- El botón «Actualizar» del aviso de versión nueva podía no hacer nada; ahora siempre recarga.
- En la bandeja se ofrecían montos candidatos aunque el total se hubiera leído con confianza alta.

### Añadido (fase 2)

- Tipos de cambio: tabla por moneda y fecha en los dos modos (moneda local por 1 USD / USD por
  1 unidad) con vista previa; tipo general o por factura, con la opción más favorable para el
  entrenador primero (tabla o tipo impreso en la factura). El tipo aplicado queda fijo.
- Registro de diferencia cambiaria («exchange difference»).
- Fondos: saldo anterior, anticipos ITF, otras fuentes y devoluciones; saldo final y mensaje de
  devolución o reembolso.
- Exportación al formulario ITF sobre la plantilla original: solo se modifican 4 partes, el resto
  se copia byte a byte; sin `calcChain.xml`, con `fullCalcOnLoad` y valores en caché.
- Límite de 78 filas: se detiene o genera formularios encadenados (C/F → B/F) sin omitir gastos
  ni repetir anticipos.
- Paquete ZIP: Excel, comprobantes nombrados como la columna C, `Detalle_fondos.csv` y LEEME.
- CI: el Excel generado se recalcula en LibreOffice y se compara con el saldo de la app.
- Plantilla publicada sin datos personales (lista de entrenadores, autores y ruta local). Quien
  tenga la plantilla original puede cargarla en Ajustes: se guarda solo en el dispositivo.

### Corregido (fase 2)

- `parseNum('0,002')` devolvía 2 (lo leía como miles): un tipo de cambio escrito así habría
  multiplicado los montos por 1000.
- Acentos dañados en los nombres de los pasos del workflow de CI.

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
