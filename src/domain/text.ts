/** Minúsculas sin tildes ni espacios sobrantes, para comparar textos. */
export const norm = (s: unknown): string =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim();

/** Nombre seguro para archivos (ASCII, sin separadores). */
export const asciiName = (s: unknown, max = 60): string =>
  String(s ?? '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9._-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, max);

/** Nombre de archivo conservando espacios y tildes, sin caracteres prohibidos. */
export const safeFileName = (s: unknown): string =>
  String(s ?? '')
    .trim()
    // eslint-disable-next-line no-control-regex
    .replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_')
    .replace(/\s+/g, ' ')
    .slice(0, 80) || 'sin_numero';

export const pad2 = (n: number): string => String(n).padStart(2, '0');

export const isoDate = (y: number, m: number, d: number): string => `${y}-${pad2(m)}-${pad2(d)}`;

export const todayISO = (now = new Date()): string =>
  isoDate(now.getFullYear(), now.getMonth() + 1, now.getDate());

/** dd/mm/aaaa a partir de aaaa-mm-dd. */
export const fmtDate = (iso: string | null | undefined): string =>
  iso ? iso.split('-').reverse().join('/') : '—';
