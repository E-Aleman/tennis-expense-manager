import Dexie from 'dexie';
import { beforeEach, describe, expect, it } from 'vitest';
import { AppDB, DB_NAME } from '../../../src/storage/db.ts';
import {
  activeDbName,
  activeProfile,
  checkPin,
  chosenProfile,
  createProfile,
  deleteProfile,
  enterProfile,
  hasLegacyData,
  leaveProfile,
  listProfiles,
  setProfilePin,
  updateProfile,
  validPin,
} from '../../../src/storage/profiles.ts';

beforeEach(async () => {
  localStorage.clear();
  sessionStorage.clear();
  for (const n of await Dexie.getDatabaseNames()) await Dexie.delete(n);
});

describe('perfiles en el aparato', () => {
  it('el primer perfil conserva la base de siempre; los demás tienen la suya', async () => {
    const a = await createProfile({ name: 'Ana', country: 'CRI' });
    const b = await createProfile({ name: 'Luis' });
    expect(a.db).toBe(DB_NAME);
    expect(b.db).toBe(`${DB_NAME}--${b.id}`);
    expect(listProfiles().map((p) => p.name)).toEqual(['Ana', 'Luis']);
    await expect(createProfile({ name: ' ana ' })).rejects.toThrow('Ya hay un perfil');
    await expect(createProfile({ name: '  ' })).rejects.toThrow('Escribe tu nombre');
  });

  it('entrar, salir y la base de datos activa', async () => {
    const a = await createProfile({ name: 'Ana' });
    const b = await createProfile({ name: 'Luis' });
    expect(activeDbName()).toBe(DB_NAME);
    enterProfile(b.id);
    expect(activeProfile()?.id).toBe(b.id);
    expect(activeDbName()).toBe(b.db);
    leaveProfile();
    expect(activeProfile()).toBeNull();
    enterProfile(a.id);
    expect(activeDbName()).toBe(DB_NAME);
  });

  it('PIN: se guarda solo la huella, se comprueba y bloquea en una sesión nueva', async () => {
    expect(validPin('123')).toBe(false);
    expect(validPin('1234')).toBe(true);
    const p = await createProfile({ name: 'Luis', pin: '4321' });
    expect(JSON.stringify(listProfiles())).not.toContain('4321');
    expect(await checkPin(p, '4321')).toBe(true);
    expect(await checkPin(p, '0000')).toBe(false);
    enterProfile(p.id);
    expect(activeProfile()?.id).toBe(p.id);
    sessionStorage.clear(); // navegador cerrado y abierto de nuevo
    expect(chosenProfile()?.id).toBe(p.id);
    expect(activeProfile()).toBeNull();
    await setProfilePin(p.id, '');
    expect(activeProfile()?.id).toBe(p.id);
    await expect(createProfile({ name: 'X', pin: '12' })).rejects.toThrow('PIN');
  });

  it('editar y borrar un perfil borra también sus datos', async () => {
    await createProfile({ name: 'Ana' });
    const b = await createProfile({ name: 'Luis' });
    updateProfile(b.id, { name: 'Luis Soto', country: 'PAN' });
    expect(listProfiles()[1]).toMatchObject({ name: 'Luis Soto', country: 'PAN' });
    expect(() => updateProfile(b.id, { name: 'ana' })).toThrow('Ya hay un perfil');
    expect(() => updateProfile(b.id, { name: '' })).toThrow('Escribe tu nombre');
    const db = new AppDB(b.db);
    await db.tours.put({ id: 't', name: 'x' } as never);
    db.close();
    enterProfile(b.id);
    await deleteProfile(b.id);
    expect(await Dexie.exists(b.db)).toBe(false);
    expect(listProfiles().map((p) => p.name)).toEqual(['Ana']);
    expect(chosenProfile()).toBeNull();
  });

  it('detecta datos guardados antes de los perfiles', async () => {
    expect(await hasLegacyData()).toBe(false);
    const db = new AppDB(DB_NAME);
    await db.tours.put({ id: 't', name: 'x', createdAt: '1' } as never);
    db.close();
    expect(await hasLegacyData()).toBe(true);
    await createProfile({ name: 'Ana' });
    expect(await hasLegacyData()).toBe(false);
  });
});
