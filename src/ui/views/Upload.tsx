import { useRef, useState } from 'react';
import type { Tour } from '../../domain/types.ts';
import { ACCEPT_ATTR } from '../../services/ingest.ts';
import { clearFinished, enqueue, useQueue } from '../../services/queue.ts';
import { StatusBadge } from '../components/Status.tsx';
import s from '../ui.module.css';

export function UploadView({ tour }: { tour: Tour }) {
  const queue = useQueue();
  const [over, setOver] = useState(false);
  const pick = useRef<HTMLInputElement>(null);
  const cam = useRef<HTMLInputElement>(null);
  const add = (files: FileList | null) => {
    if (files?.length) enqueue([...files], tour);
  };
  const done = queue.filter((x) => x.state !== 'pending' && x.state !== 'processing').length;
  const active = queue.find((x) => x.state === 'processing');
  const pct = queue.length
    ? Math.round(((done + (active?.progress ?? 0)) / queue.length) * 100)
    : 0;
  const toReview = queue.filter((x) => x.state === 'review' || x.state === 'duplicate').length;

  return (
    <>
      <div className={s.head}>
        <div>
          <h1>Cargar facturas</h1>
          <p>{tour.name}</p>
        </div>
      </div>
      <div
        className={over ? s.dropOver : s.drop}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          add(e.dataTransfer.files);
        }}
      >
        <div style={{ fontSize: 36 }} aria-hidden="true">
          🧾
        </div>
        <h2>Arrastra aquí tus facturas</h2>
        <p className={s.muted}>
          JPG, PNG, HEIC o PDF. Puedes elegir varias a la vez. El original se guarda sin cambios.
        </p>
        <p className={s.muted} style={{ fontSize: 13 }}>
          Consejo: una factura por foto, de frente, sobre un fondo liso (mejor oscuro) y sin
          cuadrículas detrás; el lector acierta mucho más.
        </p>
        <div className={s.row} style={{ justifyContent: 'center', marginTop: 10 }}>
          <button type="button" className={s.accent} onClick={() => pick.current?.click()}>
            Elegir archivos
          </button>
          <button type="button" className={s.btn} onClick={() => cam.current?.click()}>
            📷 Tomar foto
          </button>
        </div>
        <input
          ref={pick}
          type="file"
          multiple
          accept={ACCEPT_ATTR}
          hidden
          data-testid="file-input"
          onChange={(e) => {
            add(e.target.files);
            e.target.value = '';
          }}
        />
        <input
          ref={cam}
          type="file"
          accept="image/*"
          capture="environment"
          hidden
          onChange={(e) => {
            add(e.target.files);
            e.target.value = '';
          }}
        />
      </div>

      {queue.length > 0 && (
        <section className={s.card} style={{ marginTop: 14 }} aria-label="Cola de procesamiento">
          <div className={s.row}>
            <b>
              {done} de {queue.length} documentos procesados
            </b>
            <span className={s.spacer} />
            {done === queue.length && (
              <button type="button" className={`${s.btn} ${s.small}`} onClick={clearFinished}>
                Limpiar lista
              </button>
            )}
            {toReview > 0 && done === queue.length && (
              <a className={`${s.accent} ${s.small}`} href="#/bandeja">
                Revisar {toReview} →
              </a>
            )}
          </div>
          <div
            className={s.bar}
            style={{ marginTop: 8 }}
            role="progressbar"
            aria-valuenow={pct}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Progreso total"
          >
            <i style={{ width: `${pct}%` }} />
          </div>
          {queue.map((q) => (
            <div key={q.key} className={s.qrow} data-testid="queue-row">
              <span className={s.qname}>{q.name}</span>
              <StatusBadge status={q.state === 'duplicate' ? 'duplicate' : q.state} />
              {q.state === 'processing' && (
                <div className={s.bar}>
                  <i style={{ width: `${Math.round(q.progress * 100)}%` }} />
                </div>
              )}
              {q.message && <span className={s.qmsg}>{q.message}</span>}
            </div>
          ))}
        </section>
      )}
    </>
  );
}
