import { getSetting, setSetting } from '../storage/repo.ts';

/** Ajuste de la IA. Se guarda SOLO en este dispositivo y nunca entra en los respaldos. */
export interface AiSettings {
  on: boolean;
  key: string;
}

export const AI_SETTING_KEY = 'ai';
export const getAiSettings = async (): Promise<AiSettings> =>
  (await getSetting<AiSettings>(AI_SETTING_KEY)) ?? { on: false, key: '' };
export const setAiSettings = (s: AiSettings): Promise<void> => setSetting(AI_SETTING_KEY, s);

/** Clave enmascarada para mostrar en pantalla (nunca en consola ni en registros). */
export const maskKey = (k: string): string =>
  k.length > 12 ? `${k.slice(0, 7)}…${k.slice(-4)}` : '••••';
