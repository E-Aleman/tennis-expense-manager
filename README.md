# Kambira · Viáticos de gira

**https://kambira.app**

Kambira es una app para entrenadores de tenis que viajan en giras internacionales. Sirve para
fotografiar las facturas, leerlas automáticamente, revisarlas y generar la **liquidación de gastos
de la ITF** («DEV Officers Expense Form») con los saldos cuadrados.

- **Privada:** tus facturas y datos se quedan en tu teléfono o computadora. No hay cuentas en internet,
  servidor, analítica ni telemetría. Cada entrenador tiene su perfil con sus propios datos.
- **Funciona sin internet:** se instala como una app y lee las facturas en el propio dispositivo.
- **No inventa datos:** lo que no se lee con seguridad queda vacío o marcado para revisión.
- **Respeta las monedas:** cada gasto se guarda en su moneda original. La conversión a USD solo
  ocurre en la liquidación, con el tipo de cambio que tú eliges.

---

## Instalarla en el celular

La app se instala desde el navegador. No hace falta una tienda de aplicaciones.

**Android (Chrome)**

1. Abre **https://kambira.app** en Chrome.
2. Toca el menú **⋮** y luego **«Instalar app»** o **«Agregar a la pantalla de inicio»**.
3. Ábrela desde el ícono de la pelota de tenis.

**iPhone (Safari)**

1. Abre **https://kambira.app** en Safari.
2. Toca **Compartir** (el cuadrado con la flecha hacia arriba).
3. Elige **«Agregar a pantalla de inicio»** y confirma.

**Computadora (Chrome o Edge):** abre la app y usa el ícono de instalar que aparece en la barra de
direcciones.

La primera vez se descargan unos 16 MB: la app, los modelos de lectura de texto y la plantilla de la
ITF. Después todo funciona sin internet. Cuando haya una versión nueva verás el aviso **«Hay una
versión nueva disponible»**; toca **Actualizar**.

---

## Cómo se usa

Manual completo: **[docs/MANUAL.md](docs/MANUAL.md)**. Video de 1½ minutos: adjunto en la
[última versión](https://github.com/E-Aleman/tennis-expense-manager/releases/latest).

0. **Perfil:** la primera vez creas tu perfil (nombre del entrenador, país y PIN opcional). Varios
   entrenadores pueden usar el mismo aparato: cada perfil tiene sus propios datos.
1. **Giras:** crea la gira con el nombre, el entrenador, el período (`NOVEMBER-26`), el número de
   reclamación, el país predeterminado y el equipo (o «varios» para que te pregunte en cada comida).
2. **Cargar:** toma fotos o elige varios archivos a la vez (JPG, PNG, HEIC o PDF). Cada documento se
   guarda sin cambios, recibe un ID (`F-00001`) y se lee automáticamente.
3. **Bandeja:** revisa cada factura con el documento al lado. Los datos dudosos aparecen resaltados.
   Si el total no es seguro, toca el correcto entre las opciones. Si detecta un posible duplicado,
   elige **«Es la misma»** (une las fotos) o **«No es duplicado»**. Luego toca **Validar**, o
   **«Validar las que están listas»**. Puedes adjuntar más documentos o crear un **gasto manual**.
4. **Base:** busca, filtra, agrupa y exporta todas tus facturas a Excel o a un ZIP con los originales
   renombrados (`AAAA-MM-DD_PAIS_ESTABLECIMIENTO_ID`).
5. **Tipos de cambio:** registra el tipo de tu banco, tarjeta o casa de cambio, escrito como
   «moneda por 1 USD» o como «USD por 1 unidad». La app te ofrece primero la opción más favorable
   para ti. El tipo que aplicas queda fijo y no cambia aunque después edites la tabla. Aquí también
   registras la **diferencia cambiaria**.
6. **Fondos:** registra el saldo anterior, los anticipos de la ITF, los de otras fuentes y las
   devoluciones. Verás el saldo final y si debes devolver dinero o te deben un reembolso.
7. **Exportar:** genera el formulario de la ITF sobre la plantilla original, o un **paquete ZIP** con
   el Excel, los comprobantes en una carpeta por día (con la fecha y el número de la columna C), `Detalle_fondos.csv` y un LEEME. Si hay más
   de 78 gastos, puedes generar varios formularios encadenados; ningún gasto se omite.
8. **Respaldo:** descarga un respaldo ZIP con frecuencia y guárdalo fuera del teléfono. Desde aquí
   también puedes restaurar un respaldo o **importar los datos de la versión anterior** (el prototipo
   en un solo archivo HTML).

---

## Privacidad

- Todo se guarda en el navegador de tu dispositivo (IndexedDB) y nada se envía a internet.
- La app no carga nada de otros sitios (ni CDNs, ni fuentes, ni analítica). Las pruebas automáticas
  lo verifican en cada cambio.
- **Lectura con IA (opcional, apagada por defecto):** en _Ajustes_ puedes activar la lectura con
  Claude (Anthropic) usando tu propia clave de API. Solo entonces se envía la imagen o el PDF de cada
  factura a Anthropic, y nada más. Cada factura cuesta aproximadamente 1 a 3 centavos de dólar en tu
  cuenta. La clave se guarda solo en el dispositivo y nunca entra en los respaldos. Sin internet, o si
  la IA falla, se usa la lectura local.
- La plantilla de la ITF que viene con la app no incluye la lista de entrenadores ni otros datos
  personales. Si tienes la plantilla original, puedes cargarla en _Ajustes_: se guarda solo en tu
  dispositivo.

---

## Limitaciones conocidas

- **Los datos viven en un solo navegador.** Si borras los datos del navegador, cambias de teléfono o
  usas otro navegador, no los verás. Usa el respaldo para trasladarlos.
- **Las fotos HEIC** solo se ven y se leen en Safari. En otros navegadores se guarda el original y la
  factura queda para completarla a mano.
- **La lectura automática necesita un navegador reciente** (Safari 16.4 o posterior, Chrome 91 o
  posterior). En navegadores más antiguos la carga funciona, pero sin lectura.
- **La lectura local depende de la calidad de la foto.** Con fotos borrosas o arrugadas, revisa el
  total en la bandeja.
- **El Excel se verifica con LibreOffice.** Antes de entregar una liquidación, conviene abrirla en
  Microsoft Excel.
- Las fechas de más de 2 años de antigüedad se aceptan, pero quedan marcadas como dudosas.

---

## Desarrollo

Requisitos: Node.js 22 o posterior.

```bash
npm install
npm run dev            # servidor de desarrollo
npm run lint           # ESLint
npm run typecheck      # TypeScript estricto
npm test               # pruebas unitarias (Vitest)
npm run test:coverage  # con cobertura (mínimo 80 % en parsing/, excel/ y liquidation/)
npm run test:e2e       # pruebas E2E (Playwright, build de producción)
npm run build          # build de producción en dist/
```

Tecnología: Vite, React, TypeScript estricto, Dexie (IndexedDB), Tesseract.js y pdf.js en Web
Workers, `vite-plugin-pwa` y un escritor de ZIP/OOXML propio que modifica la plantilla de la ITF
sin tocar las partes que no cambian.

El CI de GitHub Actions ejecuta auditoría de dependencias, formato, lint, tipos, pruebas con
cobertura, build y E2E (escritorio y móvil, sin red, accesibilidad, rendimiento). Además abre el
Excel generado en **LibreOffice**, lo recalcula y comprueba que el saldo coincide con el de la app.
Cada push a `main` se publica en GitHub Pages (https://kambira.app).

```
src/
  domain/       tipos, países y monedas de la plantilla, categorías y reglas
  parsing/      lectura estructurada de facturas (fecha, total, moneda, país…)
  ocr/          OCR en Web Worker y PDF
  storage/      base local, respaldo, restauración y migración del prototipo
  excel/        ZIP byte a byte, Excel de la base y formulario ITF
  liquidation/  tipos de cambio, fondos y multiformulario
  ai/           lectura opcional con Claude
  services/     cola de carga y gastos manuales
  ui/           vistas y componentes
tests/          unit/, e2e/, fixtures/ (solo facturas sintéticas), libreoffice/
scripts/        recursos sin conexión y plantilla publicable
```

Este repositorio nunca debe contener facturas reales, respaldos ni datos personales.

## Licencia

[MIT](LICENSE).
