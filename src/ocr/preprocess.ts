/**
 * Preprocesado de imagen para OCR (funciones puras, sin DOM; se usan dentro de un Web Worker).
 * Portado del legacy: escala, gris con contraste y umbral adaptativo por imagen integral
 * (quita sombras y arrugas del papel térmico).
 */

export type PrepMode = 'bin' | 'gray';

/** Lado mayor objetivo para el lector. */
export const MAX_SIDE = 2200;

/** Factor de escala: nunca más de 2200 px; lo pequeño se amplía (hasta 2.5× en «bin», 2× en «gray»). */
export function scaleFor(w: number, h: number, mode: PrepMode): number {
  const L = Math.max(w, h);
  if (L > MAX_SIDE) return MAX_SIDE / L;
  return Math.min(mode === 'bin' ? 2.5 : 2, MAX_SIDE / L);
}

/** RGBA → gris (luma) con un leve aumento de contraste (equivale a `contrast(1.15)`). */
export function toGray(rgba: Uint8ClampedArray, contrast = 1.15): Float32Array {
  const n = rgba.length / 4;
  const g = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const j = i * 4;
    const r = rgba[j] ?? 0;
    const gr = rgba[j + 1] ?? 0;
    const b = rgba[j + 2] ?? 0;
    const luma = 0.2126 * r + 0.7152 * gr + 0.0722 * b;
    // La tinta térmica es gris/negra. Lo de color (cuadrícula azul, marcas de agua rosadas) se
    // aclara hacia su canal más brillante para que no compita con el texto.
    const mx = Math.max(r, gr, b);
    const chroma = mx - Math.min(r, gr, b);
    const y = luma + (mx - luma) * Math.min(1, Math.max(0, (chroma - 15) / 30));
    g[i] = Math.max(0, Math.min(255, (y - 128) * contrast + 128));
  }
  return g;
}

/**
 * Umbral adaptativo (Bradley): un píxel es negro si es T % más oscuro que el promedio
 * de su vecindad de radio R. Usa una imagen integral para que sea O(n).
 */
export function localMean(g: Float32Array, W: number, H: number, R: number): Float32Array {
  const I = new Float64Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y++) {
    let r = 0;
    for (let x = 0; x < W; x++) {
      r += g[y * W + x] ?? 0;
      I[(y + 1) * (W + 1) + x + 1] = (I[y * (W + 1) + x + 1] ?? 0) + r;
    }
  }
  const m = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    const y0 = Math.max(0, y - R);
    const y1 = Math.min(H, y + R + 1);
    for (let x = 0; x < W; x++) {
      const x0 = Math.max(0, x - R);
      const x1 = Math.min(W, x + R + 1);
      const sum =
        (I[y1 * (W + 1) + x1] ?? 0) -
        (I[y0 * (W + 1) + x1] ?? 0) -
        (I[y1 * (W + 1) + x0] ?? 0) +
        (I[y0 * (W + 1) + x0] ?? 0);
      m[y * W + x] = sum / ((y1 - y0) * (x1 - x0));
    }
  }
  return m;
}

/** Radio de vecindad para el umbral local. */
const radiusOf = (W: number, H: number) => Math.max(8, Math.round(Math.min(W, H) / 40));

/**
 * Contraste mínimo (en niveles de gris) para considerar un trazo como tinta. Las líneas de una hoja
 * cuadriculada, las arrugas y la textura de la mesa quedan por debajo; la tinta térmica, por encima.
 */
export const MIN_INK = 48;

export function adaptiveThreshold(
  g: Float32Array,
  W: number,
  H: number,
  T = 0.12,
  minInk = MIN_INK,
): Uint8ClampedArray {
  const m = localMean(g, W, H, radiusOf(W, H));
  const out = new Uint8ClampedArray(W * H);
  for (let i = 0; i < W * H; i++) {
    const v = g[i] ?? 0;
    const mu = m[i] ?? 0;
    out[i] = v < mu * (1 - T) && mu - v >= minInk ? 0 : 255;
  }
  return out;
}

/**
 * Tinta sobre papel claro: como `adaptiveThreshold`, pero descarta lo que está sobre fondo oscuro
 * (espirales de cuaderno, tapas, mesa). Sirve para ubicar el recibo, no para leerlo.
 */
export function inkOnPaper(g: Float32Array, W: number, H: number): Uint8ClampedArray {
  const R = radiusOf(W, H);
  const m = localMean(g, W, H, R);
  const sorted = Float32Array.from(m).sort();
  const paper = sorted[Math.floor(sorted.length * 0.95)] ?? 255;
  const out = new Uint8ClampedArray(W * H);
  for (let i = 0; i < W * H; i++) {
    const v = g[i] ?? 0;
    const mu = m[i] ?? 0;
    out[i] = mu >= paper * 0.8 && v < mu * 0.88 && mu - v >= MIN_INK ? 0 : 255;
  }
  return out;
}

/** Gris «limpio»: lo que no alcanza el contraste de la tinta se vuelve blanco (quita la cuadrícula). */
export function cleanGray(g: Float32Array, W: number, H: number, minInk = MIN_INK): Float32Array {
  const m = localMean(g, W, H, radiusOf(W, H));
  const out = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) {
    const v = g[i] ?? 0;
    const d = (m[i] ?? 0) - v;
    // Rampa suave entre minInk/2 y minInk para no cortar los bordes de las letras.
    out[i] =
      d >= minInk
        ? v
        : d <= minInk / 2
          ? 255
          : v + (255 - v) * (1 - (d - minInk / 2) / (minInk / 2));
  }
  return out;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Tramo continuo con más tinta del perfil por encima del umbral, tolerando huecos. Con `minFrac`,
 * los tramos más angostos que esa fracción pesan menos (un espiral de cuaderno es angosto y oscuro;
 * un recibo, ancho y de tinta repartida).
 */
function mainRun(
  profile: Float32Array,
  thr: number,
  gap: number,
  minFrac = 0,
): [number, number] | null {
  let best: [number, number] | null = null;
  let bestScore = 0;
  let start = -1;
  let last = -1;
  let mass = 0;
  const close = () => {
    if (start < 0) return;
    const len = last - start + 1;
    const score = minFrac ? mass * Math.min(1, len / (minFrac * profile.length)) ** 2 : mass;
    if (score > bestScore) {
      bestScore = score;
      best = [start, last];
    }
  };
  for (let i = 0; i < profile.length; i++) {
    const v = profile[i] ?? 0;
    if (v < thr) continue;
    if (start < 0 || i - last > gap) {
      close();
      start = i;
      mass = 0;
    }
    last = i;
    mass += v;
  }
  close();
  return best;
}

function smooth(p: Float32Array, k: number): Float32Array {
  const out = new Float32Array(p.length);
  let s = 0;
  for (let i = 0; i < p.length + k; i++) {
    if (i < p.length) s += p[i] ?? 0;
    if (i - 2 * k - 1 >= 0) s -= p[i - 2 * k - 1] ?? 0;
    const c = i - k;
    if (c >= 0 && c < p.length) out[c] = s / (2 * k + 1);
  }
  return out;
}

/**
 * Ubica el recibo dentro de la foto: la zona con más tinta, por columnas y luego por filas.
 * `bin` es la imagen ya binarizada (0 = tinta). Devuelve la caja con un margen, o null si no hay
 * una zona clara (en ese caso se lee la foto completa).
 */
export function findInkBox(bin: Uint8ClampedArray, W: number, H: number): Box | null {
  const col = new Float32Array(W);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) if (bin[y * W + x] === 0) col[x] = (col[x] ?? 0) + 1;
  const cs = smooth(col, Math.max(2, Math.round(W / 60)));
  const cMax = Math.max(...cs);
  if (cMax <= 0) return null;
  const cr = mainRun(cs, cMax * 0.08, Math.round(W / 14), 0.3);
  if (!cr) return null;
  const row = new Float32Array(H);
  for (let y = 0; y < H; y++)
    for (let x = cr[0]; x <= cr[1]; x++) if (bin[y * W + x] === 0) row[y] = (row[y] ?? 0) + 1;
  const rs = smooth(row, Math.max(2, Math.round(H / 80)));
  const rMax = Math.max(...rs);
  const rr = mainRun(rs, rMax * 0.06, Math.round(H / 10));
  if (!rr) return null;
  const px = Math.round(W * 0.03);
  const py = Math.round(H * 0.02);
  const x = Math.max(0, cr[0] - px);
  const y = Math.max(0, rr[0] - py);
  const box = { x, y, w: Math.min(W, cr[1] + px + 1) - x, h: Math.min(H, rr[1] + py + 1) - y };
  // Si el recibo ocupa casi toda la foto, no vale la pena recortar; si es diminuto, mejor no fiarse.
  const frac = (box.w * box.h) / (W * H);
  return frac > 0.9 || frac < 0.04 ? null : box;
}

/** Escribe un canal de gris (0–255) en un búfer RGBA opaco. */
export function grayToRgba(v: ArrayLike<number>, rgba: Uint8ClampedArray): void {
  for (let i = 0; i < v.length; i++) {
    const j = i * 4;
    const x = v[i] ?? 0;
    rgba[j] = x;
    rgba[j + 1] = x;
    rgba[j + 2] = x;
    rgba[j + 3] = 255;
  }
}
