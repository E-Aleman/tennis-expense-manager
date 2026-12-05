/// <reference lib="webworker" />
import { adaptiveThreshold, grayToRgba, scaleFor, toGray, type PrepMode } from './preprocess.ts';

export interface PrepRequest {
  id: number;
  blob: Blob;
  mode: PrepMode;
}
export type PrepResponse =
  | { id: number; ok: true; blob: Blob; width: number; height: number }
  | { id: number; ok: false; error: string };

/** Prepara la foto fuera del hilo principal para que la interfaz no se congele. */
self.onmessage = async (ev: MessageEvent<PrepRequest>) => {
  const { id, blob, mode } = ev.data;
  try {
    let bmp: ImageBitmap;
    try {
      bmp = await createImageBitmap(blob, { imageOrientation: 'from-image' });
    } catch {
      bmp = await createImageBitmap(blob);
    }
    const sc = scaleFor(bmp.width, bmp.height, mode);
    const W = Math.max(1, Math.round(bmp.width * sc));
    const H = Math.max(1, Math.round(bmp.height * sc));
    const canvas = new OffscreenCanvas(W, H);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('Sin contexto 2D');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bmp, 0, 0, W, H);
    bmp.close();
    const img = ctx.getImageData(0, 0, W, H);
    const g = toGray(img.data);
    grayToRgba(mode === 'bin' ? adaptiveThreshold(g, W, H) : g, img.data);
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
