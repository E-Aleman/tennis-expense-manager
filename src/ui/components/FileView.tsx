import { useEffect, useRef, useState } from 'react';
import { pdfThumb } from '../../ocr/pdf.ts';
import { ACCEPT_ATTR } from '../../services/ingest.ts';
import { getFile } from '../../storage/repo.ts';
import { useFileUrl } from '../hooks.ts';
import s from '../ui.module.css';

const ZOOMS = [1, 1.5, 2, 3];

interface Props {
  fileIds: readonly string[];
  /** Adjuntar más documentos (fotos de la misma compra, voucher, comprobante de un gasto manual). */
  onAttach?: (files: File[]) => void;
  /** Quitar el documento que se está viendo. */
  onRemove?: (fileId: string) => void;
}

/** Documento original en grande, con zoom. Los PDF se muestran como imagen de la primera página. */
export function FileView({ fileIds, onAttach, onRemove }: Props) {
  const [idx, setIdx] = useState(0);
  const [zoom, setZoom] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const id = fileIds[Math.min(idx, fileIds.length - 1)];
  const f = useFileUrl(id);
  // La imagen del PDF se guarda junto con el id del archivo: si cambia el archivo, deja de aplicarse.
  const [pdf, setPdf] = useState<{ id: string; img: string } | null>(null);
  const isPdf = f?.type === 'application/pdf';

  useEffect(() => {
    if (!isPdf || !id) return;
    let alive = true;
    void getFile(id).then(async (x) => {
      if (x && alive) setPdf({ id, img: await pdfThumb(x.data, 1.6) });
    });
    return () => {
      alive = false;
    };
  }, [isPdf, id]);

  const attach = onAttach && (
    <>
      <button
        type="button"
        className={`${s.btn} ${s.small}`}
        onClick={() => input.current?.click()}
      >
        ＋ Adjuntar documento
      </button>
      <input
        ref={input}
        type="file"
        hidden
        multiple
        accept={ACCEPT_ATTR}
        data-testid="attach-input"
        onChange={(e) => {
          const list = [...(e.target.files ?? [])];
          e.target.value = '';
          if (list.length) onAttach(list);
        }}
      />
    </>
  );

  if (!fileIds.length)
    return (
      <div className={s.empty}>
        <p>Sin documento adjunto.</p>
        {attach}
      </div>
    );
  if (!f) return <div className={s.empty}>Cargando documento…</div>;

  const isImg = f.type.startsWith('image/');
  const src = isImg ? f.url : pdf && pdf.id === id ? pdf.img : '';
  const z = ZOOMS[zoom] ?? 1;

  return (
    <div>
      <div className={s.row} style={{ marginBottom: 8 }}>
        <button
          type="button"
          className={`${s.btn} ${s.small}`}
          onClick={() => setZoom((v) => Math.max(0, v - 1))}
          disabled={zoom === 0}
          aria-label="Alejar"
        >
          −
        </button>
        <span className={s.muted} aria-live="polite">
          {Math.round(z * 100)} %
        </span>
        <button
          type="button"
          className={`${s.btn} ${s.small}`}
          onClick={() => setZoom((v) => Math.min(ZOOMS.length - 1, v + 1))}
          disabled={zoom === ZOOMS.length - 1}
          aria-label="Acercar"
        >
          +
        </button>
        <span className={s.spacer} />
        {fileIds.length > 1 && (
          <span className={s.muted}>
            Documento {idx + 1} de {fileIds.length}{' '}
            <button
              type="button"
              className={`${s.btn} ${s.small}`}
              onClick={() => setIdx((i) => (i + 1) % fileIds.length)}
            >
              Siguiente
            </button>
          </span>
        )}
        <a className={`${s.btn} ${s.small}`} href={f.url} target="_blank" rel="noreferrer">
          Abrir original
        </a>
      </div>
      <div className={s.stage}>
        {src ? (
          <img
            src={src}
            alt={`Documento original: ${f.name}`}
            className={z === 1 ? s.fit : undefined}
            style={z === 1 ? undefined : { width: `${z * 100}%` }}
          />
        ) : (
          <div className={s.empty} style={{ color: '#c9d3e0' }}>
            {isImg
              ? 'Vista previa no disponible en este navegador (p. ej. HEIC). Usa «Abrir original».'
              : 'Preparando la vista del PDF…'}
          </div>
        )}
      </div>
      {(onAttach || onRemove) && (
        <div className={s.row} style={{ marginTop: 8 }}>
          {attach}
          {onRemove && id && (
            <button
              type="button"
              className={`${s.danger} ${s.small}`}
              onClick={() => {
                setIdx(0);
                onRemove(id);
              }}
            >
              Quitar este documento
            </button>
          )}
        </div>
      )}
    </div>
  );
}
