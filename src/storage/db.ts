import Dexie, { type Table } from 'dexie';
import type { Fund, Invoice, RateEntry, Setting, StoredFile, Tour } from '../domain/types.ts';

export const DB_NAME = 'tennis-expense-manager';

/**
 * Base de datos local (IndexedDB). Cada cambio de esquema se agrega como una versión nueva
 * con su `upgrade`, nunca se edita una versión publicada.
 */
export class AppDB extends Dexie {
  tours!: Table<Tour, string>;
  invoices!: Table<Invoice, string>;
  files!: Table<StoredFile, string>;
  rates!: Table<RateEntry, string>;
  funds!: Table<Fund, string>;
  settings!: Table<Setting, string>;

  constructor(name = DB_NAME) {
    super(name);
    this.version(1).stores({
      tours: 'id, createdAt',
      invoices: 'id, tourId, &docId, state, issueDate, fileHash, currency, country, createdAt',
      files: 'id, sha256',
      rates: 'id, currency, [currency+date]',
      funds: 'id, tourId, date',
      settings: 'key',
    });
  }
}

let instance: AppDB | null = null;

let nameOf: () => string = () => DB_NAME;

/** La app indica de qué perfil es la base de datos (ver profiles.ts). */
export const setDbNameSource = (f: () => string): void => {
  nameOf = f;
};

export const getDB = (): AppDB => (instance ??= new AppDB(nameOf()));

/** Solo para pruebas: usa otra base de datos. */
export const setDB = (db: AppDB | null): void => {
  instance = db;
};

/** Mensaje claro para los errores de almacenamiento. */
export function storageErrorText(e: unknown): string {
  const err = e as { name?: string; message?: string; inner?: { name?: string } } | null;
  const name = err?.inner?.name ?? err?.name ?? '';
  if (name === 'QuotaExceededError')
    return 'Se agotó el espacio de almacenamiento. Exporta un respaldo y libera espacio.';
  if (name === 'SecurityError' || name === 'InvalidStateError')
    return `El navegador no permite guardar datos aquí (${name}). Evita el modo privado.`;
  return (name ? `${name}: ` : '') + (err?.message ?? String(e));
}
