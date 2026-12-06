import type { ReadVia } from '../domain/types.ts';
import { mergeReads } from '../parsing/merge.ts';
import { parseReceipt, type ParseContext, type ParsedReceipt } from '../parsing/receipt.ts';
import { ocrImage } from './engine.ts';
import { readPdf } from './pdf.ts';

export interface ReceiptRead {
  r: ParsedReceipt;
  text: string;
  via: ReadVia;
  error?: string;
}

const OCR_IMAGE = /^image\/(jpeg|png|webp|gif|bmp|heic|heif)$/;

/**
 * Lectura local (sin internet):
 * - PDF: texto digital o, si es escaneado, render + OCR.
 * - Imagen: OCR con umbral adaptativo; si el total o la fecha quedan dudosos, segunda pasada en gris
 *   y se fusionan ambas lecturas.
 * Nunca lanza: ante un error devuelve una lectura vacía con el motivo.
 */
export async function readReceiptLocal(
  file: { type: string; data: ArrayBuffer },
  ctx: ParseContext,
  progress?: (p: number) => void,
): Promise<ReceiptRead> {
  const empty = (via: ReadVia, error?: string): ReceiptRead => ({
    r: parseReceipt('', ctx),
    text: '',
    via,
    ...(error ? { error } : {}),
  });
  try {
    if (file.type === 'application/pdf') {
      const p = await readPdf(file.data, progress);
      return { r: parseReceipt(p.text, ctx), text: p.text, via: p.mode };
    }
    if (!OCR_IMAGE.test(file.type))
      return empty('none', 'formato no compatible con la lectura automática');
    const blob = new Blob([file.data], { type: file.type });
    const t1 = await ocrImage(blob, 'bin', (p) => progress?.(p * 0.4));
    let r = parseReceipt(t1, ctx);
    let all = t1;
    if (r.conf.amount !== 'high' || !r.date) {
      const t2 = await ocrImage(blob, 'gray', (p) => progress?.(0.4 + p * 0.3));
      r = mergeReads(r, parseReceipt(t2, ctx));
      all = `${t1}\n-----\n${t2}`;
      // Último intento: la foto completa sin recortar (por si el recorte se equivocó de zona).
      if (r.total === null || !r.date) {
        const t3 = await ocrImage(blob, 'bin', (p) => progress?.(0.7 + p * 0.3), false);
        r = mergeReads(r, parseReceipt(t3, ctx));
        all = `${all}\n-----\n${t3}`;
      }
      if (r.currency === null || r.total === null) r = mergeReads(parseReceipt(all, ctx), r);
    }
    progress?.(1);
    return { r, text: all, via: 'local' };
  } catch (e) {
    return empty('none', e instanceof Error ? e.message : String(e));
  }
}
