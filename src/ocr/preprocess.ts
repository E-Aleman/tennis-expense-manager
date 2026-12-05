/**
 * Preprocesado de imagen para OCR (funciones puras, sin DOM; se usan dentro de un Web Worker).
 * Portado del legacy: escala, gris con contraste y umbral adaptativo por imagen integral
 * (quita sombras y arrugas del papel térmico).
 */

export type PrepMode = 'bin' | 'gray';

/** Lado mayor objetivo para el lector. */
export const MAX_SIDE = 2200;

/** Factor de escala: nunca más de 2200 px; en «bin» se amplían las fotos pequeñas hasta 2.5×. */
export function scaleFor(w: number, h: number, mode: PrepMode): number {
  const L = Math.max(w, h);
  if (L > MAX_SIDE) return MAX_SIDE / L;
  return mode === 'bin' ? Math.min(2.5, MAX_SIDE / L) : 1;
}

/** RGBA → gris (luma) con un leve aumento de contraste (equivale a `contrast(1.15)`). */
export function toGray(rgba: Uint8ClampedArray, contrast = 1.15): Float32Array {
  const n = rgba.length / 4;
  const g = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const j = i * 4;
    const y = 0.2126 * (rgba[j] ?? 0) + 0.7152 * (rgba[j + 1] ?? 0) + 0.0722 * (rgba[j + 2] ?? 0);
    g[i] = Math.max(0, Math.min(255, (y - 128) * contrast + 128));
  }
  return g;
}

/**
 * Umbral adaptativo (Bradley): un píxel es negro si es T % más oscuro que el promedio
 * de su vecindad de radio R. Usa una imagen integral para que sea O(n).
 */
export function adaptiveThreshold(
  g: Float32Array,
  W: number,
  H: number,
  T = 0.12,
): Uint8ClampedArray {
  const I = new Float64Array((W + 1) * (H + 1));
  for (let y = 0; y < H; y++) {
    let r = 0;
    for (let x = 0; x < W; x++) {
      r += g[y * W + x] ?? 0;
      I[(y + 1) * (W + 1) + x + 1] = (I[y * (W + 1) + x + 1] ?? 0) + r;
    }
  }
  const R = Math.max(8, Math.round(Math.min(W, H) / 40));
  const out = new Uint8ClampedArray(W * H);
  for (let y = 0; y < H; y++) {
    const y0 = Math.max(0, y - R);
    const y1 = Math.min(H, y + R + 1);
    for (let x = 0; x < W; x++) {
      const x0 = Math.max(0, x - R);
      const x1 = Math.min(W, x + R + 1);
      const n = (y1 - y0) * (x1 - x0);
      const sum =
        (I[y1 * (W + 1) + x1] ?? 0) -
        (I[y0 * (W + 1) + x1] ?? 0) -
        (I[y1 * (W + 1) + x0] ?? 0) +
        (I[y0 * (W + 1) + x0] ?? 0);
      out[y * W + x] = (g[y * W + x] ?? 0) * n < sum * (1 - T) ? 0 : 255;
    }
  }
  return out;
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
