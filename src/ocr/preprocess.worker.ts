/// <reference lib="webworker" />
import {
  adaptiveThreshold,
  cleanGray,
  findInkBox,
  inkOnPaper,
  grayToRgba,
  scaleFor,
  toGray,
  type Box,
  type PrepMode,
} from './preprocess.ts';

export interface PrepRequest {
  id: number;
  blob: Blob;
  mode: PrepMode;
  /** Recortar al recibo antes de leer (por omisión, sí). */
  crop?: boolean;
}
export type PrepResponse =
  | { id: number; ok: true; blob: Blob; width: number; height: number }
  | { id: number; ok: false; error: string };

/** Lado mayor de la imagen pequeña con la que se ubica el recibo. */
const LOCATE_SIDE = 900;

function ctx2d(c: OffscreenCanvas): OffscreenCanvasRenderingContext2D {
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Sin contexto 2D');
  ctx.imageSmoothingQuality = 'high';
  return ctx;
}

/** Ubica el recibo en una versión reducida de la foto (en coordenadas de la foto original). */
function locate(bmp: ImageBitmap): Box {
  const full = { x: 0, y: 0, w: bmp.width, h: bmp.height };
  const s = Math.min(1, LOCATE_SIDE / Math.max(bmp.width, bmp.height));
  const W = Math.max(1, Math.round(bmp.width * s));
  const H = Math.max(1, Math.round(bmp.height * s));
  const c = new OffscreenCanvas(W, H);
  const ctx = ctx2d(c);
  ctx.drawImage(bmp, 0, 0, W, H);
  const b = findInkBox(inkOnPaper(toGray(ctx.getImageData(0, 0, W, H).data), W, H), W, H);
  if (!b) return full;
  return {
    x: Math.round(b.x / s),
    y: Math.round(b.y / s),
    w: Math.round(b.w / s),
    h: Math.round(b.h / s),
  };
}

/** Prepara la foto fuera del hilo principal para que la interfaz no se congele. */
self.onmessage = async (ev: MessageEvent<PrepRequest>) => {
  const { id, blob, mode, crop = true } = ev.data;
  try {
    let bmp: ImageBitmap;
    try {
      bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' });
    } catch {
      bmp = await createImageBitmap(blob);
    }
    // Recorta al recibo (quita la mesa, la hoja cuadriculada, etc.) y lo amplía para el lector.
    const box = crop ? locate(bmp) : { x: 0, y: 0, w: bmp.width, h: bmp.height };
    const sc = scaleFor(box.w, box.h, mode);
    const W = Math.max(1, Math.round(box.w * sc));
    const H = Math.max(1, Math.round(box.h * sc));
    const canvas = new OffscreenCanvas(W, H);
    const ctx = ctx2d(canvas);
    ctx.drawImage(bmp, box.x, box.y, box.w, box.h, 0, 0, W, H);
    bmp.close();
    const img = ctx.getImageData(0, 0, W, H);
    const g = toGray(img.data);
    grayToRgba(mode === 'bin' ? adaptiveThreshold(g, W, H) : cleanGray(g, W, H), img.data);
    ctx.putImageData(img, 0, 0);
    const out = await canvas.convertToBlob({ type: 'image/png' });
    (self as DedicatedWorkerGlobalScope).postMessage({
      id,
      ok: true,
      blob: out,
      width: W,
      height: H,
    } satisfies PrepResponse);
  } catch (e) {
    (self as DedicatedWorkerGlobalScope).postMessage({
      id,
      ok: false,
      error: e instanceof Error ? e.message : String(e),
    } satisfies PrepResponse);
  }
};
