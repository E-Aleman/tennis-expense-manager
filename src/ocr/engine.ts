import { createWorker, OEM, type Worker as TessWorker } from 'tesseract.js';
import type { PrepMode } from './preprocess.ts';
import type { PrepRequest, PrepResponse } from './preprocess.worker.ts';

/** URL absoluta de un recurso servido desde el propio sitio. */
export const assetUrl = (path: string): string =>
  new URL(`${import.meta.env.BASE_URL}${path}`, self.location.href).href;

/* ---------- Preprocesado en Web Worker ---------- */

let prep: Worker | null = null;
let seq = 0;
const pending = new Map<number, (r: PrepResponse) => void>();

function prepWorker(): Worker {
  if (prep) return prep;
  prep = new Worker(new URL('./preprocess.worker.ts', import.meta.url), { type: 'module' });
  prep.onmessage = (ev: MessageEvent<PrepResponse>) => {
    pending.get(ev.data.id)?.(ev.data);
    pending.delete(ev.data.id);
  };
  return prep;
}

/** Escala y limpia la foto en un worker. Si el navegador no puede (p. ej. HEIC), devuelve el original. */
export async function preprocess(blob: Blob, mode: PrepMode, crop = true): Promise<Blob> {
  if (typeof OffscreenCanvas === 'undefined') return blob;
  const id = ++seq;
  const res = await new Promise<PrepResponse>((resolve) => {
    pending.set(id, resolve);
    prepWorker().postMessage({ id, blob, mode, crop } satisfies PrepRequest);
  });
  return res.ok ? res.blob : blob;
}

/* ---------- Tesseract (su propio Web Worker, modelos locales) ---------- */

let engine: Promise<TessWorker> | null = null;
let onProgress: ((p: number) => void) | null = null;

function getEngine(): Promise<TessWorker> {
  engine ??= createWorker(['spa', 'eng'], OEM.LSTM_ONLY, {
    workerPath: assetUrl('vendor/tesseract/worker.min.js'),
    corePath: assetUrl('vendor/tesseract/core/tesseract-core-simd-lstm.wasm.js'),
    langPath: assetUrl('vendor/tesseract/lang'),
    gzip: true,
    workerBlobURL: false,
    cacheMethod: 'none', // el service worker ya guarda los modelos
    logger: (m: { status: string; progress: number }) => {
      if (m.status === 'recognizing text' && Number.isFinite(m.progress)) onProgress?.(m.progress);
    },
  });
  engine.catch(() => {
    engine = null;
  });
  return engine;
}

/** Cola: una lectura a la vez (Tesseract procesa una imagen por worker). */
let chain: Promise<unknown> = Promise.resolve();

export function recognize(img: Blob, progress?: (p: number) => void): Promise<string> {
  const run = async () => {
    const w = await getEngine();
    onProgress = progress ?? null;
    try {
      const r = await w.recognize(img);
      return r.data.text ?? '';
    } finally {
      onProgress = null;
    }
  };
  const p = chain.then(run, run);
  chain = p.catch(() => undefined);
  return p;
}

/** Lee una foto con el preprocesado indicado. */
export async function ocrImage(
  blob: Blob,
  mode: PrepMode,
  progress?: (p: number) => void,
  crop = true,
): Promise<string> {
  return recognize(await preprocess(blob, mode, crop), progress);
}

export async function terminateOcr(): Promise<void> {
  const e = engine;
  engine = null;
  if (e) await (await e).terminate();
  prep?.terminate();
  prep = null;
}
