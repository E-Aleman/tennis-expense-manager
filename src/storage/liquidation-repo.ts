import type { AppliedRate, Fund, Invoice, RateEntry } from '../domain/types.ts';
import { getDB } from './db.ts';
import { nowISO, uid } from './ids.ts';
import { getSetting, setSetting } from './repo.ts';

/* ---------------- Tabla de tipos de cambio ---------------- */

export function newRate(p: Partial<RateEntry> = {}): RateEntry {
  return {
    id: uid(),
    currency: '',
    date: '',
    usdPerUnit: 0,
    mode: 'localPerUsd',
    input: 0,
    note: '',
    createdAt: nowISO(),
    ...p,
  };
}

/** Cambiar o borrar un tipo de la tabla NO modifica los gastos ni fondos ya guardados. */
export const saveRate = (r: RateEntry): Promise<string> => getDB().rates.put(r);
export const deleteRate = (id: string): Promise<void> => getDB().rates.delete(id);

/* ---------------- Tipo aplicado a facturas ---------------- */

/** Congela el tipo de cambio en las facturas indicadas (cada una conserva el suyo). */
export async function applyRates(
  items: readonly { id: string; rate: AppliedRate }[],
): Promise<void> {
  const db = getDB();
  await db.transaction('rw', db.invoices, async () => {
    const t = nowISO();
    for (const { id, rate } of items) {
      const e = await db.invoices.get(id);
      if (e) await db.invoices.put({ ...e, rate, updatedAt: t });
    }
  });
}

/* ---------------- Fondos ---------------- */

export function newFund(
  tourId: string,
  p: Partial<Fund> = {},
): Omit<Fund, 'rate'> & { rate: AppliedRate | null } {
  const t = nowISO();
  return {
    id: uid(),
    tourId,
    kind: 'itf',
    date: t.slice(0, 10),
    source: '',
    currency: 'USD',
    amount: 0,
    rate: null,
    createdAt: t,
    updatedAt: t,
    ...p,
  };
}

export const saveFund = (f: Fund): Promise<string> =>
  getDB().funds.put({ ...f, updatedAt: nowISO() });
export const deleteFund = (id: string): Promise<void> => getDB().funds.delete(id);

/* ---------------- Plantilla ITF propia (opcional, solo en este dispositivo) ---------------- */

const TEMPLATE_KEY = 'itfTemplate';

export interface OwnTemplate {
  name: string;
  data: ArrayBuffer;
  savedAt: string;
}

export const getOwnTemplate = (): Promise<OwnTemplate | undefined> =>
  getSetting<OwnTemplate>(TEMPLATE_KEY);
export const setOwnTemplate = (t: OwnTemplate | null): Promise<void> =>
  t ? setSetting(TEMPLATE_KEY, t) : getDB().settings.delete(TEMPLATE_KEY);

/** Plantilla para exportar: la original del usuario si la cargó, si no la publicada (sin lista). */
export async function loadTemplate(): Promise<{ bytes: Uint8Array; own: boolean }> {
  const own = await getOwnTemplate();
  if (own) return { bytes: new Uint8Array(own.data), own: true };
  const res = await fetch(`${import.meta.env.BASE_URL}templates/itf-expense-form.xlsx`);
  if (!res.ok) throw new Error('No se pudo cargar la plantilla ITF.');
  return { bytes: new Uint8Array(await res.arrayBuffer()), own: false };
}

export type { Invoice };
