import Dexie from 'dexie';
import { DB_NAME } from './db.ts';
import { uid } from './ids.ts';

/**
 * Perfiles de entrenador en este aparato. Cada perfil tiene su propia base de datos local
 * (giras, facturas, archivos, tipos de cambio, fondos y ajustes, incluida la clave de IA):
 * un perfil nunca ve los datos de otro. No hay servidor ni cuentas en internet.
 *
 * El PIN es opcional: evita que otra persona abra tu perfil desde la app en un aparato
 * compartido. Se guarda solo su huella (PBKDF2 con sal), nunca el PIN. No cifra los datos.
 */
export interface Profile {
  id: string;
  name: string;
  /** País predeterminado (ISO3) para las giras nuevas. */
  country: string;
  /** Nombre de la base de datos local del perfil. */
  db: string;
  pin?: { salt: string; hash: string };
  createdAt: string;
}

const LIST = 'kambira.perfiles';
const ACTIVE = 'kambira.perfil';
const UNLOCKED = 'kambira.desbloqueado';
const ITERATIONS = 150_000;

const local = (): Storage | null => {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
};
const session = (): Storage | null => {
  try {
    return globalThis.sessionStorage ?? null;
  } catch {
    return null;
  }
};

export function listProfiles(): Profile[] {
  try {
    const v: unknown = JSON.parse(local()?.getItem(LIST) ?? '[]');
    return Array.isArray(v)
      ? v.filter((p): p is Profile => !!p && typeof p.id === 'string' && typeof p.db === 'string')
      : [];
  } catch {
    return [];
  }
}

const saveList = (l: readonly Profile[]) => local()?.setItem(LIST, JSON.stringify(l));

export const profileById = (id: string | null | undefined): Profile | null =>
  listProfiles().find((p) => p.id === id) ?? null;

/** Perfil elegido (aunque esté bloqueado con PIN). */
export const chosenProfile = (): Profile | null => profileById(local()?.getItem(ACTIVE));

/** Perfil abierto: elegido y, si tiene PIN, desbloqueado en esta sesión del navegador. */
export function activeProfile(): Profile | null {
  const p = chosenProfile();
  if (!p) return null;
  return !p.pin || session()?.getItem(UNLOCKED) === p.id ? p : null;
}

/** Base de datos que usa la app: la del perfil abierto o, sin perfiles, la de siempre. */
export const activeDbName = (): string => activeProfile()?.db ?? DB_NAME;

/** Entra al perfil (la app se recarga después para abrir su base de datos). */
export function enterProfile(id: string): void {
  local()?.setItem(ACTIVE, id);
  session()?.setItem(UNLOCKED, id);
}

/** Sale del perfil: la próxima carga muestra la lista de perfiles. */
export function leaveProfile(): void {
  local()?.removeItem(ACTIVE);
  session()?.removeItem(UNLOCKED);
}

const hex = (b: ArrayBuffer | Uint8Array) =>
  [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join('');
const unhex = (s: string) => new Uint8Array((s.match(/../g) ?? []).map((h) => parseInt(h, 16)));

export const validPin = (pin: string): boolean => /^\d{4,8}$/.test(pin);

async function pinHash(pin: string, salt: Uint8Array): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, [
    'deriveBits',
  ]);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: ITERATIONS },
    key,
    256,
  );
  return hex(bits);
}

export async function makePin(pin: string): Promise<{ salt: string; hash: string }> {
  if (!validPin(pin)) throw new Error('El PIN debe tener de 4 a 8 números.');
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { salt: hex(salt), hash: await pinHash(pin, salt) };
}

export async function checkPin(p: Profile, pin: string): Promise<boolean> {
  if (!p.pin) return true;
  return (await pinHash(pin, unhex(p.pin.salt))) === p.pin.hash;
}

/**
 * Crea un perfil. El primero usa la base de datos de siempre: quien ya tenía giras
 * y facturas las encuentra en su perfil.
 */
export async function createProfile(d: {
  name: string;
  country?: string;
  pin?: string;
}): Promise<Profile> {
  const name = d.name.trim();
  if (!name) throw new Error('Escribe tu nombre.');
  const list = listProfiles();
  if (list.some((p) => p.name.toLowerCase() === name.toLowerCase()))
    throw new Error('Ya hay un perfil con ese nombre en este aparato.');
  const id = uid();
  const p: Profile = {
    id,
    name,
    country: d.country ?? '',
    db: list.some((x) => x.db === DB_NAME) ? `${DB_NAME}--${id}` : DB_NAME,
    createdAt: new Date().toISOString(),
    ...(d.pin ? { pin: await makePin(d.pin) } : {}),
  };
  saveList([...list, p]);
  return p;
}

export function updateProfile(id: string, patch: Partial<Pick<Profile, 'name' | 'country'>>): void {
  const name = patch.name?.trim();
  if (patch.name !== undefined && !name) throw new Error('Escribe tu nombre.');
  const list = listProfiles();
  if (name && list.some((p) => p.id !== id && p.name.toLowerCase() === name.toLowerCase()))
    throw new Error('Ya hay un perfil con ese nombre en este aparato.');
  saveList(list.map((p) => (p.id === id ? { ...p, ...patch, ...(name ? { name } : {}) } : p)));
}

/** Pone, cambia o quita (pin vacío) el PIN del perfil. */
export async function setProfilePin(id: string, pin: string): Promise<void> {
  const made = pin ? await makePin(pin) : null;
  saveList(
    listProfiles().map((p) => {
      if (p.id !== id) return p;
      const { pin: _old, ...rest } = p;
      return made ? { ...rest, pin: made } : rest;
    }),
  );
}

/** Borra el perfil y TODOS sus datos de este aparato. */
export async function deleteProfile(id: string): Promise<void> {
  const p = profileById(id);
  if (!p) return;
  await Dexie.delete(p.db);
  saveList(listProfiles().filter((x) => x.id !== id));
  if (local()?.getItem(ACTIVE) === id) leaveProfile();
}

/** ¿Hay datos de antes de los perfiles (giras guardadas sin perfil)? */
export async function hasLegacyData(): Promise<boolean> {
  if (listProfiles().some((p) => p.db === DB_NAME)) return false;
  if (!(await Dexie.exists(DB_NAME))) return false;
  const db = new Dexie(DB_NAME);
  try {
    await db.open();
    return db.tables.some((t) => t.name === 'tours') && (await db.table('tours').count()) > 0;
  } catch {
    return false;
  } finally {
    db.close();
  }
}
