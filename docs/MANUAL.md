# Manual de Kambira

**Kambira** te ayuda a llevar los viáticos de una gira: fotografías las facturas, la app las lee, tú
las revisas y al final genera la **liquidación de gastos de la ITF** con los saldos cuadrados.

- Dirección: **https://kambira.app**
- Video de 1½ minutos: «Cómo usar Kambira» (adjunto en la
  [página de versiones](https://github.com/E-Aleman/tennis-expense-manager/releases/latest)).

---

## Índice

1. [Antes de empezar](#1-antes-de-empezar)
2. [Tu perfil](#2-tu-perfil)
3. [Crear una gira](#3-crear-una-gira)
4. [Cargar facturas](#4-cargar-facturas)
5. [Revisar en la Bandeja](#5-revisar-en-la-bandeja)
6. [Tipos de cambio](#6-tipos-de-cambio)
7. [Fondos y saldo](#7-fondos-y-saldo)
8. [Exportar la liquidación](#8-exportar-la-liquidación)
9. [Base: todas tus facturas](#9-base-todas-tus-facturas)
10. [Respaldo](#10-respaldo)
11. [Ajustes](#11-ajustes)
12. [Preguntas frecuentes](#12-preguntas-frecuentes)

---

## 1. Antes de empezar

**Instálala como app** (no hace falta tienda de aplicaciones):

| Aparato                   | Cómo                                                                |
| ------------------------- | ------------------------------------------------------------------- |
| Android (Chrome)          | Abre kambira.app → menú **⋮** → **Instalar app**                    |
| iPhone (Safari)           | Abre kambira.app → **Compartir** → **Agregar a pantalla de inicio** |
| Computadora (Chrome/Edge) | Abre kambira.app → ícono de instalar en la barra de direcciones     |

La primera vez descarga unos 16 MB. Después **funciona sin internet**: puedes cargar y revisar
facturas en el avión o en el hotel sin wifi.

**Tus datos son tuyos.** Todo se guarda en tu aparato. No hay servidor ni cuenta en internet, y nadie
más ve tus facturas. Por eso es importante el [respaldo](#10-respaldo).

Cuando salga una versión nueva verás el aviso **«Hay una versión nueva disponible»**. Toca
**Actualizar**.

---

## 2. Tu perfil

La primera vez que abres Kambira te pide **crear tu perfil**:

- **Nombre del entrenador:** escríbelo como debe ir en el formulario ITF (celda C4).
- **País predeterminado:** el país donde normalmente estás de gira (lo puedes cambiar en cada gira).
- **PIN (opcional):** de 4 a 8 números. Úsalo si otras personas usan el mismo celular o computadora.

Toca **Crear perfil y entrar**.

### Varios entrenadores

Cada entrenador tiene **su propio perfil con sus propios datos**:

- **Cada uno en su celular:** cada entrenador abre kambira.app en su aparato y crea su perfil. Los
  datos de uno nunca llegan al otro.
- **Un aparato compartido** (por ejemplo, la computadora de la federación): en la barra lateral toca
  **Cambiar perfil** → **＋ Nuevo perfil**. Al abrir la app, cada uno elige su nombre en
  **«¿Quién eres?»**. Si el perfil tiene PIN, lo pide.

> Si ya usabas Kambira antes de los perfiles, tus giras y facturas quedan en el primer perfil que
> crees.

> **Importante:** el PIN evita que otra persona abra tu perfil desde la app, pero no cifra los datos.
> Si lo olvidas no se puede recuperar. Con un respaldo puedes restaurar tus datos en un perfil nuevo.

---

## 3. Crear una gira

Ve a **Giras** → **＋ Nueva gira** y completa:

| Campo                   | Para qué sirve                                                      |
| ----------------------- | ------------------------------------------------------------------- |
| Nombre de la gira       | Para reconocerla (p. ej. «COSAT noviembre»)                         |
| Entrenador              | Viene de tu perfil (celda C4 del formulario)                        |
| Inicio y fin de la gira | La app avisa si una factura tiene fecha fuera de la gira            |
| Período                 | Se llena solo con el mes de inicio (p. ej. `NOVEMBER-26`, celda M4) |
| Nº de reclamación       | El número que te da la ITF                                          |
| País predeterminado     | Viene de tu perfil                                                  |
| Equipo                  | Femenino, masculino o «varios» (te pregunta en cada comida)         |

Si tienes varias giras, elige la **Gira activa** en la barra lateral. Todo lo que cargas va a esa
gira.

---

## 4. Cargar facturas

En **Cargar** toca el recuadro para **tomar fotos** o **elegir varios archivos a la vez**: JPG, PNG,
HEIC o PDF.

- Cada documento recibe un número (`F-00001`) y se guarda **tal cual**, sin cambios.
- La app lee la fecha, la hora, el total, la moneda, el país y el tipo de gasto **en el propio
  aparato**.
- Puedes seguir cargando mientras lee: verás «3 de 3 documentos procesados» al terminar.

**Para que lea mejor:**

- Foto de frente, con buena luz y sin sombras.
- Que el recibo ocupe casi toda la foto (la app recorta la mesa o el cuaderno, pero ayuda).
- Si el papel está arrugado, estíralo un poco.

---

## 5. Revisar en la Bandeja

La **Bandeja** muestra las facturas que faltan por revisar. A la izquierda la lista; al centro la
foto (con zoom); a la derecha los datos.

- **Amarillo:** dato dudoso, revísalo.
- **Rojo:** falta un dato obligatorio (por ejemplo el nº de factura).
- **Total dudoso:** la app te muestra opciones; toca la correcta.
- **Posible duplicado:** elige **«Es la misma»** (une las fotos) o **«No es duplicado»**.
- **Fecha fuera de la gira:** marca la casilla para confirmar que es correcta (p. ej. un vuelo
  comprado antes).

Cuando todo esté bien toca **Validar**. Con **«Validar las que están listas»** validas de una vez las
que no tienen dudas.

Otros botones útiles:

- **＋ Adjuntar documento:** agrega otra foto a la misma factura (p. ej. el voucher de la tarjeta).
- **＋ Nuevo gasto manual:** para un gasto sin factura (se registra igual en la liquidación).

---

## 6. Tipos de cambio

La ITF liquida en **dólares (USD)**. Cada gasto queda en su moneda original y solo se convierte
aquí.

1. Ve a **Tipos de cambio** → **＋ Nuevo tipo**.
2. Elige la moneda y la fecha, y escribe el tipo **como te lo dieron**:
   - «colones por 1 USD» (p. ej. 500), o
   - «USD por 1 colón» (p. ej. 0.002).
3. Toca **Guardar tipo de cambio**.
4. Toca **Aplicar la opción más favorable a todas**, o elige el tipo de cada gasto.

El tipo aplicado a un gasto queda **fijo** aunque después cambies la tabla. Aquí también registras la
**diferencia cambiaria**.

---

## 7. Fondos y saldo

En **Fondos** registras el dinero que recibiste o devolviste:

- **Saldo anterior** (de la liquidación pasada)
- **Anticipo de la ITF**
- **Anticipos de otras fuentes**
- **Devoluciones**

Arriba ves al instante el **saldo final en USD** y un mensaje claro: si **debes devolver** dinero a la
ITF o si **te deben un reembolso**.

---

## 8. Exportar la liquidación

En **Exportar** la app revisa que todo esté completo (facturas validadas, tipos de cambio, fondos).
Si falta algo, te dice qué y te lleva ahí.

- **⇩ Descargar Excel:** el formulario oficial de la ITF («DEV Officers Expense Form») lleno sobre la
  plantilla original. El saldo del Excel se compara con el de la app (✓).
- **⇩ Paquete de liquidación (ZIP):** lo que envías a la ITF:

```
Liquidacion_<gira>_<período>_paquete.zip
├── Liquidacion_<gira>_<período>.xlsx
├── Comprobantes/
│   ├── 2026-11-14/
│   │   ├── 2026-11-14_1.png
│   │   └── 2026-11-14_2.pdf
│   └── 2026-11-20/
│       └── 2026-11-20_3.jpg
├── Detalle_fondos.csv
└── LEEME.txt
```

Los comprobantes van **en una carpeta por día**, y cada archivo lleva la fecha y el número de recibo
de la columna C del Excel.

Si hay más de 78 gastos, la app genera **varios formularios encadenados** (el saldo de uno pasa al
siguiente). Ningún gasto se omite.

> Antes de entregar, abre el Excel en Microsoft Excel y revísalo.

---

## 9. Base: todas tus facturas

**Base** reúne las facturas de todas tus giras. Puedes buscar, filtrar, agruparlas y exportarlas a
Excel o a un ZIP con los originales.

---

## 10. Respaldo

Como todo vive en tu aparato, **si pierdes el celular o borras los datos del navegador, pierdes tus
facturas**. Por eso:

1. Ve a **Respaldo** → **⇩ Descargar respaldo**.
2. Guarda el ZIP **fuera del teléfono** (correo, Drive, computadora).
3. Hazlo **al final de cada gira** (o cada pocos días durante la gira).

Para pasar tus datos a otro aparato, abre Kambira allí, crea tu perfil y usa **Restaurar o importar**
con ese ZIP. Antes de aplicar verás qué se agrega, qué se reemplaza y qué se borra.

El respaldo **nunca** incluye la clave de IA.

---

## 11. Ajustes

- **Tu perfil:** cambia tu nombre o tu país, pon, cambia o quita el PIN, o **borra el perfil** con
  todos sus datos (pide escribir el nombre para confirmar).
- **Lectura con IA (opcional, apagada):** si tienes una clave de Claude (Anthropic) puedes activar una
  lectura más precisa. Solo entonces la foto de cada factura se envía a Anthropic. Cuesta de 1 a 3
  centavos de dólar por factura en tu cuenta. Sin internet se usa la lectura local.
- **Plantilla ITF:** si tienes la plantilla original con la lista de entrenadores, cárgala aquí.
- **Almacenamiento:** cuánto espacio usas y la opción de pedir almacenamiento persistente.

---

## 12. Preguntas frecuentes

**¿Otro entrenador puede ver mis facturas?**
No. Si usa su propio celular, nunca tiene acceso a tus datos. Si comparten un aparato, cada perfil
ve solo lo suyo; ponle PIN al tuyo.

**¿Puedo usarla en el celular y en la computadora a la vez?**
Los datos no se sincronizan solos (no hay servidor). Pásalos con un respaldo: descárgalo en uno y
restáuralo en el otro.

**Olvidé mi PIN.**
No se puede recuperar: así nadie más puede entrar a tu perfil. Crea un perfil nuevo (con otro
nombre) y restaura tu último respaldo.

**La app leyó mal un total.**
Corrígelo en la Bandeja antes de validar. Con fotos más nítidas y de frente lee mejor.

**¿Qué pasa si no tengo internet?**
Todo funciona igual: cargar, leer, revisar, exportar y respaldar. Solo la lectura con IA (opcional)
necesita internet.

**¿Una factura en dólares y otra en colones?**
Cada una queda en su moneda. Solo se convierten a USD en la liquidación, con el tipo de cambio que
tú registras.
