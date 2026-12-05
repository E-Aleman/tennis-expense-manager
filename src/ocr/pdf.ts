import { assetUrl, ocrImage } from './engine.ts';

type PdfJs = typeof import('pdfjs-dist');
let lib: Promise<PdfJs> | null = null;

/** pdf.js se carga solo cuando hace falta; su worker se sirve desde el sitio. */
function pdfjs(): Promise<PdfJs> {
  lib ??= import('pdfjs-dist').then((m) => {
    m.GlobalWorkerOptions.workerPort = new Worker(
      new URL('pdfjs-dist/build/pdf.worker.min.mjs', import.meta.url),
      { type: 'module' },
    );
    return m;
  });
  lib.catch(() => {
    lib = null;
  });
  return lib;
}

async function open(data: ArrayBuffer) {
  const m = await pdfjs();
  const task = m.getDocument({
    // copia: pdf.js transfiere el búfer al worker y el original debe quedar intacto
    data: new Uint8Array(data.slice(0)),
    cMapUrl: assetUrl('vendor/pdfjs/cmaps/'),
    cMapPacked: true,
    standardFontDataUrl: assetUrl('vendor/pdfjs/standard_fonts/'),
  });
  const doc = await task.promise;
  return { doc, close: () => task.destroy() };
}

/** Agrupa los fragmentos de texto en líneas según su altura en la página. */
function linesOf(items: readonly { str?: string; transform?: number[] }[]): string {
  const rows: string[] = [];
  let line: string[] = [];
  let lastY: number | null = null;
  for (const it of items) {
    if (typeof it.str !== 'string' || !it.transform) continue;
    const y = Math.round(it.transform[5] ?? 0);
    if (lastY !== null && Math.abs(y - lastY) > 3) {
      rows.push(line.join(' '));
      line = [];
    }
    line.push(it.str);
    lastY = y;
  }
  if (line.length) rows.push(line.join(' '));
  return rows.join('\n');
}

export interface PdfRead {
  text: string;
  mode: 'pdf-texto' | 'pdf-ocr';
}

/**
 * PDF digital: extrae su texto (hasta 3 páginas).
 * PDF escaneado (sin texto): convierte las primeras 2 páginas en imagen y las lee con OCR.
 */
export async function readPdf(data: ArrayBuffer, progress?: (p: number) => void): Promise<PdfRead> {
  const { doc, close } = await open(data);
  try {
    let text = '';
    for (let i = 1; i <= Math.min(doc.numPages, 3); i++) {
      const tc = await (await doc.getPage(i)).getTextContent();
      text += `${linesOf(tc.items as { str?: string; transform?: number[] }[])}\n`;
    }
    if (text.replace(/\s/g, '').length >= 40) return { text, mode: 'pdf-texto' };

    const n = Math.min(doc.numPages, 2);
    let ocr = '';
    for (let i = 1; i <= n; i++) {
      const page = await doc.getPage(i);
      const vp = page.getViewport({ scale: 2.2 });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(vp.width);
      canvas.height = Math.ceil(vp.height);
      await page.render({ canvas, viewport: vp }).promise;
      const png = await new Promise<Blob>((res, rej) =>
        canvas.toBlob(
          (b) => (b ? res(b) : rej(new Error('No se pudo convertir la página'))),
          'image/png',
        ),
      );
      ocr += `${await ocrImage(png, 'bin', (p) => progress?.((i - 1 + p) / n))}\n`;
    }
    return { text: ocr, mode: 'pdf-ocr' };
  } finally {
    await close();
  }
}

/** Miniatura de la primera página (JPEG en data URL) para la vista previa. */
export async function pdfThumb(data: ArrayBuffer, scale = 0.6): Promise<string> {
  try {
    const { doc, close } = await open(data);
    try {
      const page = await doc.getPage(1);
      const vp = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.ceil(vp.width);
      canvas.height = Math.ceil(vp.height);
      await page.render({ canvas, viewport: vp }).promise;
      return canvas.toDataURL('image/jpeg', 0.75);
    } finally {
      await close();
    }
  } catch {
    return '';
  }
}
