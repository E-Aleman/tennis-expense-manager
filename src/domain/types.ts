import type { CatKey, PayMethod, TeamChoice } from './categories.ts';

export type Confidence = 'high' | 'low' | 'none';

/** Campos con nivel de confianza propio. */
export type ConfField =
  'date' | 'time' | 'amount' | 'currency' | 'country' | 'merchant' | 'invoice' | 'cat';

export type ConfMap = Partial<Record<ConfField, Confidence>>;

export type ReadVia = 'local' | 'pdf-texto' | 'pdf-ocr' | 'ia' | 'manual' | 'none';

/** Tipo de cambio aplicado y congelado en un movimiento (fase 2). */
export interface AppliedRate {
  /** USD que vale 1 unidad de la moneda. */
  usdPerUnit: number;
  mode: 'localPerUsd' | 'usdPerLocal';
  /** Lo que escribió el usuario, en el modo elegido. */
  input: number;
}

export type TeamDefault = Exclude<TeamChoice, '-'>;

export interface Tour {
  id: string;
  name: string;
  coach: string;
  /** Período de liquidación, p. ej. «NOVEMBER-26» (celda M4). */
  period: string;
  /** Número de reclamación (celda J4). */
  claimNo: string;
  /** ISO3 o vacío. */
  defaultCountry: string;
  /** Equipo predeterminado para las comidas; vacío = «varios», se pregunta en cada comida. */
  team: TeamDefault;
  /** Primer y último día de la gira (AAAA-MM-DD); opcionales (las giras antiguas no los tienen). */
  startDate?: string;
  endDate?: string;
  createdAt: string;
  updatedAt: string;
}

/** Estado guardado de una factura. Los estados de la cola (pendiente, procesando, error) no se guardan. */
export type InvoiceState = 'review' | 'validated';

export interface Invoice {
  id: string;
  /** Identificador visible y único: F-00001. */
  docId: string;
  tourId: string;
  state: InvoiceState;

  /** Fecha de emisión (AAAA-MM-DD), distinta de la fecha de carga. */
  issueDate: string | null;
  /** Hora de emisión (HH:MM, 24 h). */
  issueTime: string | null;
  /** Número de recibo para la columna C del formulario ITF. */
  receipt: string;

  merchant: string;
  invoiceNo: string;
  /** ISO3 o null. */
  country: string | null;
  /** ISO 4217 o null. */
  currency: string | null;

  subtotal: number | null;
  tax: number | null;
  discount: number | null;
  tip: number | null;
  total: number | null;
  /** Montos candidatos al total, de más a menos probable. */
  totalCandidates: number[];
  /** El usuario confirmó el total (aunque parezca alto o dudoso). */
  totalConfirmed: boolean;
  /** El usuario confirmó que la fecha es correcta aunque caiga fuera de la gira. */
  dateConfirmed?: boolean;
  /** Tipo de cambio impreso en el comprobante (moneda local por 1 USD), 0 si no hay. */
  printedRate: number;

  payMethod: PayMethod;
  cat: CatKey | '';
  team: TeamChoice;
  /** «comida» cuando se sabe que es comida pero no cuál. */
  catHint: '' | 'comida';
  /** Concepto corto (máx. 17). */
  concept: string;
  /** Detalle ampliado (columna Q). */
  detail: string;
  detailManual: boolean;
  /** Artículos leídos (descripción). */
  items: string;

  conf: ConfMap;
  readVia: ReadVia;
  ocrText: string;

  /** Archivos originales; el primero es el principal. */
  fileIds: string[];
  /** SHA-256 del archivo principal. */
  fileHash: string;

  /** Posible duplicado de otra factura (id), pendiente de resolver. */
  dupOf: string | null;
  dupWhy: string;
  /** Facturas que el usuario confirmó que NO son duplicado de esta. */
  notDup: string[];

  /** Tipo de cambio congelado (fase 2). */
  rate: AppliedRate | null;

  uploadedAt: string;
  createdAt: string;
  updatedAt: string;
  validatedAt: string | null;
}

/** Documento original guardado byte a byte. */
export interface StoredFile {
  id: string;
  name: string;
  type: string;
  size: number;
  sha256: string;
  data: ArrayBuffer;
  createdAt: string;
}

export type StoredFileMeta = Omit<StoredFile, 'data'>;

export interface RateEntry {
  id: string;
  currency: string;
  date: string;
  usdPerUnit: number;
  mode: AppliedRate['mode'];
  input: number;
  note: string;
  createdAt: string;
}

export type FundKind = 'prev' | 'itf' | 'other' | 'returned';

export interface Fund {
  id: string;
  tourId: string;
  kind: FundKind;
  date: string;
  source: string;
  currency: string;
  amount: number;
  rate: AppliedRate;
  createdAt: string;
  updatedAt: string;
}

export interface Setting<T = unknown> {
  key: string;
  value: T;
}
