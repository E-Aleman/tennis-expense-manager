/**
 * Textos de OCR SINTÉTICOS (inventados) que imitan facturas reales de gira.
 * Nunca se agregan facturas ni datos reales a este repositorio.
 */
import type { Confidence } from '../../src/domain/types.ts';

export interface ReceiptFixture {
  name: string;
  /** País predeterminado de la gira (contexto). */
  country: string | null;
  /** Fechas de la gira (contexto), si se conocen. */
  tour?: { start: string; end: string };
  text: string;
  expect: {
    total: number | null;
    totalConf: Confidence;
    currency: string | null;
    date: string | null;
    dateConf?: Confidence;
    time?: string | null;
    timeConf?: Confidence;
    country?: string | null;
    cat?: string;
    /** El total correcto debe aparecer entre los candidatos (lecturas dudosas). */
    candidate?: number;
    invoice?: string;
    printedRate?: number;
  };
}

export const RECEIPTS: ReceiptFixture[] = [
  {
    name: 'efectivo con vuelto (colones, miles con punto)',
    country: 'CRI',
    text: `SODA LA CANCHA
Ced. Juridica 3-101-000000
Tel. 2200-0000
Fecha: 14/11/2026 Hora: 13:05
1 Casado pollo 4.500
2 Refresco natural 2.400
Subtotal 6.900
Servicio 10% 690
IVA 13% 897
TOTAL 8.487
Efectivo 10.000
Cambio 1.513`,
    expect: {
      total: 8487,
      totalConf: 'high',
      currency: 'CRC',
      date: '2026-11-14',
      dateConf: 'high',
      time: '13:05',
      timeConf: 'high',
      cat: 'almuerzo',
    },
  },
  {
    name: 'propina en EE. UU. (fecha mm/dd y hora PM)',
    country: null,
    text: `JOE'S DINER
123 Main St
Miami, FL 33130
11/08/26 7:42 PM
Server: Ann Table 12
Burger 14.50
Fries 4.25
Soda 2.75
Subtotal 21.50
Tax 1.51
Total 23.01
Tip 4.60
Card: VISA
Amount Paid 27.61`,
    expect: {
      total: 27.61,
      totalConf: 'high',
      currency: 'USD',
      date: '2026-11-08',
      dateConf: 'low',
      time: '19:42',
      timeConf: 'high',
      country: 'USA',
    },
  },
  {
    name: 'hotel en quetzales (gira con país predeterminado distinto)',
    country: 'CRI',
    text: `HOTEL CASA ANTIGUA
NIT 0000000-0
Antigua Guatemala
FACTURA No. A-4521
Fecha de emision: 03/11/2026
Huesped: Equipo Nacional
Habitacion doble 3 noches Q 1,350.00
IVA 12% Q 162.00
Impuesto turismo 10% Q 135.00
TOTAL A PAGAR Q 1,647.00
Tarjeta de credito`,
    expect: {
      total: 1647,
      totalConf: 'high',
      currency: 'GTQ',
      date: '2026-11-03',
      dateConf: 'high',
      country: 'GTM',
      cat: 'hotel',
      invoice: 'A-4521',
    },
  },
  {
    name: 'voucher de tarjeta sin la palabra total',
    country: 'CRI',
    text: `BANCO DEMO
VOUCHER DE VENTA
COMERCIO: RESTAURANTE EL FOGON
TERMINAL 00000000
FECHA 21/11/26 HORA 20:15
AUTORIZACION 000000
MONTO CRC 15,750.00
FIRMA`,
    expect: {
      total: 15750,
      totalConf: 'low',
      currency: 'CRC',
      date: '2026-11-21',
      dateConf: 'high',
      time: '20:15',
      cat: 'cena',
    },
  },
  {
    name: 'supermercado con IVA (pesos mexicanos con $)',
    country: 'MEX',
    text: `SUPERMERCADO LA COMER
RFC: AAA000000AAA
Sucursal Polanco, Ciudad de Mexico
Fecha: 2026-11-18 10:22
Agua natural 1.5L 2 x 18.50 37.00
Gatorade 600ml 3 x 22.00 66.00
Platanos 1.2 kg 28.80
SUBTOTAL $ 113.64
IVA 16% $ 18.16
TOTAL $ 131.80
EFECTIVO $ 200.00
CAMBIO $ 68.20`,
    expect: {
      total: 131.8,
      totalConf: 'high',
      currency: 'MXN',
      date: '2026-11-18',
      dateConf: 'high',
      time: '10:22',
      cat: 'super',
    },
  },
  {
    name: 'Uber cobrado en dólares en Costa Rica',
    country: 'CRI',
    text: `Uber
Gracias por viajar
Your trip November 20, 2026
Total del viaje $12.40
Tarifa del viaje 10.15
Tarifa de reserva 1.60
Peaje 0.65
Pagado con Visa $12.40
San Jose, Costa Rica`,
    expect: {
      total: 12.4,
      totalConf: 'high',
      currency: 'USD',
      date: '2026-11-20',
      dateConf: 'low',
      country: 'CRI',
      cat: 'taxi',
    },
  },
  {
    name: 'PDF digital con descuento',
    country: 'CRI',
    text: `Tennis Pro Shop S.A.
Factura Electronica N° 00100001010000012345
Fecha de emision: 25/11/2026
Descripcion Cant Precio Total
Encordado Luxilon 2 12,000.00 24,000.00
Overgrip pack 1 6,500.00 6,500.00
Subtotal 30,500.00
Descuento 10% 3,050.00
IVA 13% 3,568.50
Total comprobante 31,018.50`,
    expect: {
      total: 31018.5,
      totalConf: 'high',
      currency: 'CRC',
      date: '2026-11-25',
      dateConf: 'high',
      cat: 'material',
    },
  },
  {
    name: '«Total colones» con «Total dólares» de referencia',
    country: 'CRI',
    text: `RESTAURANTE MAR AZUL
Puntarenas, Costa Rica
Fecha 12/11/2026 19:30
Mesa: 4
Pescado entero 9.800
Ensalada 3.200
Subtotal 13.000
Servicio 10% 1.300
IVA 13% 1.690
Total colones 15.990
Tipo de cambio 510
Total dolares 31.35`,
    expect: {
      total: 15990,
      totalConf: 'high',
      currency: 'CRC',
      date: '2026-11-12',
      time: '19:30',
      country: 'CRI',
      cat: 'cena',
      printedRate: 510,
    },
  },
  {
    name: 'total con un dígito perdido (T0TAL 395S)',
    country: 'CRI',
    text: `CAFETERIA EL SOL
Fecha: 05/11/2026
Cafe americano 1 1500
Empanada 2 2000
SUBTOTAL 3500
IVA 13% 455
T0TAL 395S`,
    expect: {
      total: 395,
      totalConf: 'low',
      currency: 'CRC',
      date: '2026-11-05',
      candidate: 3955,
    },
  },
  {
    name: 'total con el punto decimal perdido (TOTAL 2350 en vez de 23.50)',
    country: null,
    text: `CAFE CENTRAL
Miami FL 33101
Date: 11/15/2026
Latte 5.50
Bagel 15.30
Subtotal 20.80
Tax 2.70
TOTAL 2350
VISA`,
    expect: {
      total: 2350,
      totalConf: 'low',
      currency: 'USD',
      date: '2026-11-15',
      candidate: 23.5,
    },
  },
  // ---- Formatos vistos en facturas reales de gira (todo inventado: comercios, montos, números) ----
  {
    name: 'aeropuerto: «GRAN TOTAL ₡» con «TOTAL EN $» de referencia y hora sin dos puntos',
    country: 'CRI',
    tour: { start: '2026-11-18', end: '2026-11-23' },
    text: `CAFETERIA PISTA SUR S.A.
Cedula Juridica: 3-101-999999
Hora de Impresion: 19/11/2026 - 12 14
Medio de pago Tarjeta
1.00 Emparedado de pavo 3,100.00 3,100.00
SUB-TOTAL: 2,743.36
DESCUENTO: 0.00
IVA: 356.64
TOTAL E: 3,100
GRAN TOTAL E: 3,100
TOTAL EN $: 6.74
CANCELO CON:
(Tarjeta) E 3,100.00`,
    expect: {
      total: 3100,
      totalConf: 'high',
      currency: 'CRC',
      date: '2026-11-19',
      dateConf: 'high',
      time: '12:14',
      cat: 'almuerzo',
    },
  },
  {
    name: 'voucher BAC: «VENTA C4,200.00», «VISA C50000» no es un monto, fecha «NOV 21, 26»',
    country: 'CRI',
    tour: { start: '2026-11-18', end: '2026-11-23' },
    text: `BAC
CLUB DE RAQUETA DEL ESTE
SAN JOSE - SAN JOSE
CCREINGO999
VISA C50000 ************1234
NOV 21, 26 - 09:41
VENTA C4,200.00
** DUPLICADO **
-- COPIA DE CLIENTE --`,
    expect: {
      total: 4200,
      totalConf: 'low',
      currency: 'CRC',
      date: '2026-11-21',
      dateConf: 'high',
      time: '09:41',
    },
  },
  {
    name: 'voucher BAC con «TOTAL CRC12,345.00» (código pegado al monto)',
    country: 'CRI',
    text: `BAC
SODA EL PORTON
COMPRA
VISA ************9999
AUTO: 123456 FACT: 000777
FECHA:NOV 22, 26 - 14:49
TOTAL CRC12,345.00
VALIDO SIN FIRMA`,
    expect: { total: 12345, totalConf: 'low', currency: 'CRC', date: '2026-11-22', time: '14:49' },
  },
  {
    name: 'supermercado: subtotal = total (IVA incluido), «TR#» no es la lira turca',
    country: 'CRI',
    text: `MXM CENTRO
CORPORACION SUPERMERCADOS DEL VALLE S.R.L.
TDA#1111 OP#00000012 TE# 003 TR# 00099
GALLETAS 12345678901 1,200 G
REFRESCO 12345678902 900 G
Subtotal ¢ 2,100
Total ¢ 2,100
TARJETAS ON ¢ 2,100
IVA% PRECIO IVA TOTAL
G13% 1,858 242 2,100
https://www.ejemplo.net *Moneda CRC*
20/11/26 17:27:48 1111 03 0001 0012
# CUOTAS: 1
TOTAL: ¢ 2,100`,
    expect: {
      total: 2100,
      totalConf: 'high',
      currency: 'CRC',
      date: '2026-11-20',
      time: '17:27',
      cat: 'super',
    },
  },
  {
    name: 'El Salvador: propina, «TOTAL A PAGAR $» y país por el NRC',
    country: 'CRI',
    text: `DOCUMENTO TRIBUTARIO ELECTRONICO
RESTAURANTE LA TERMINAL
NIT: 00000000000000
NRC: 1234567
1 CAPUCCINO GRANDE 4.00 4.00
SUBTOTAL $: 4.00
TOTAL $: 4.00
PROPINA $ : 0.40
TOTAL A PAGAR $: 4.40
TOTAL RECIBIDO $: 4.40
CAMBIO $: 0.00
TODOS LOS MONTOS EN USD $
EMISION:19/11/2026 07:15:20 AM
DTE-01-S001P001-000000000012345`,
    expect: {
      total: 4.4,
      totalConf: 'high',
      currency: 'USD',
      date: '2026-11-19',
      time: '07:15',
      timeConf: 'high',
      country: 'SLV',
      cat: 'desayuno',
    },
  },
  {
    name: 'farmacia: «MONTO» sin símbolo y hora «p. m.»',
    country: 'CRI',
    text: `FARMACIA SALUD TOTAL S.A.
Cedula: 3-101-888888
***Venta***
Fecha: 21/11/2026 01:43:15 p. m.
Factura: 12345
TARJETA: 400000XXXXXX0000
MONTO: 2,500.00
ISV: 0.00`,
    expect: {
      total: 2500,
      totalConf: 'low',
      currency: 'CRC',
      date: '2026-11-21',
      time: '13:43',
      timeConf: 'high',
      cat: 'farmacia',
    },
  },
  {
    name: 'fecha mm/dd resuelta por la gira y resolución de 2024 ignorada',
    country: 'CRI',
    tour: { start: '2026-11-05', end: '2026-11-15' },
    text: `Soda Las Palmas
TIQUET T001/123456 Mesa: 1
11/10/2026 1:08:57 Sala:A
2 CASADO CON POLLO 9,000.00
1 NARANJADA 1,500.00
SUBTOTAL C: 9,292.04
13% 1,207.96
TOTAL COLONES: 10,500
Total Dolares: 23.33
TASA DE CAMBIO 450.00
Tarjeta 10500.00 0.00
Autorizada mediante resolucion MH-DGT-RES-0027-2024 del 2024-11-19`,
    expect: {
      total: 10500,
      totalConf: 'high',
      currency: 'CRC',
      date: '2026-11-10',
      printedRate: 450,
    },
  },
];
