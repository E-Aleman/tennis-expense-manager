import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';
import { fmtDate } from '../../domain/text.ts';
import {
  backupFileName,
  buildBackup,
  previewRestore,
  readBackup,
  restoreBackup,
  type ParsedBackup,
  type RestoreMode,
  type RestoreRow,
} from '../../storage/backup.ts';
import { storageErrorText } from '../../storage/db.ts';
import { getOwnTemplate } from '../../storage/liquidation-repo.ts';
import {
  getSetting,
  requestPersistence,
  setSetting,
  storageInfo,
  type StorageInfo,
} from '../../storage/repo.ts';
import { download } from '../hooks.ts';
import { Modal } from '../Modal.tsx';
import { useToast } from '../toast.tsx';
import s from '../ui.module.css';

const mb = (n: number) => `${(n / 1048576).toFixed(1)} MB`;

function RestoreDialog({ backup, onClose }: { backup: ParsedBackup; onClose: () => void }) {
  const toast = useToast();
  const [mode, setMode] = useState<RestoreMode>('merge');
  const [rows, setRows] = useState<RestoreRow[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => {
    let alive = true;
    void previewRestore(backup, mode).then((r) => alive && setRows(r));
    return () => {
      alive = false;
    };
  }, [backup, mode]);
  const removed = rows?.reduce((n, r) => n + r.removed, 0) ?? 0;

  const run = async () => {
    setBusy(true);
    setErr('');
    try {
      await restoreBackup(backup, mode);
      toast(
        backup.source === 'legacy'
          ? 'Datos de la versión anterior importados'
          : 'Respaldo restaurado',
      );
      onClose();
    } catch (e) {
      setErr(`NO se restauró nada: ${storageErrorText(e)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      title={
        backup.source === 'legacy' ? 'Importar desde la versión anterior' : 'Restaurar respaldo'
      }
      onClose={onClose}
      footer={
        <>
          <button type="button" className={s.btn} onClick={onClose}>
            Cancelar
          </button>
          <button
            type="button"
            className={mode === 'replace' ? s.danger : s.primary}
            disabled={busy || !rows}
            onClick={() => void run()}
          >
            {mode === 'replace'
              ? 'Reemplazar todo'
              : backup.source === 'legacy'
                ? 'Importar'
                : 'Restaurar'}
          </button>
        </>
      }
    >
      <p className={s.muted}>
        {backup.source === 'legacy' ? 'Respaldo del prototipo' : 'Respaldo'} del{' '}
        {fmtDate(backup.exportedAt.slice(0, 10))} · Giras:{' '}
        {backup.tours.map((t) => t.name).join(', ') || '—'}
      </p>
      <label className={s.field}>
        <span>Modo</span>
        <select
          className={s.input}
          value={mode}
          onChange={(e) => setMode(e.target.value as RestoreMode)}
        >
          <option value="merge">
            Combinar: agregar lo nuevo y reemplazar lo que tenga el mismo identificador
          </option>
          <option value="replace">
            Reemplazar todo: borrar los datos actuales y dejar solo el respaldo
          </option>
        </select>
      </label>
      <table className={s.table} style={{ marginTop: 10 }} data-testid="restore-preview">
        <thead>
          <tr>
            <th>Datos</th>
            <th style={{ textAlign: 'right' }}>En el respaldo</th>
            <th style={{ textAlign: 'right' }}>Se agregan</th>
            <th style={{ textAlign: 'right' }}>Se reemplazan</th>
            <th style={{ textAlign: 'right' }}>Se borran</th>
          </tr>
        </thead>
        <tbody>
          {rows?.map((r) => (
            <tr key={r.kind}>
              <td>{r.label}</td>
              <td className={s.num}>{r.inBackup}</td>
              <td className={s.num}>{r.added}</td>
              <td className={s.num}>{r.replaced}</td>
              <td className={s.num}>{r.removed}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {backup.source === 'legacy' && (
        <div className={s.note}>
          Las monedas y países se convierten a sus códigos ISO; las facturas sin confirmar quedan en
          la bandeja.
        </div>
      )}
      {backup.warnings.length > 0 && (
        <div className={s.warn} data-testid="restore-warnings">
          <b>Avisos:</b>
          <ul style={{ margin: '4px 0 0 18px', padding: 0 }}>
            {backup.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </div>
      )}
      {mode === 'replace' && removed > 0 && (
        <div className={s.err}>
          Se borrarán {removed} registros actuales que no están en el respaldo. Esta acción no se
          puede deshacer.
        </div>
      )}
      <p className={s.muted}>
        Todo se aplica en una sola operación: si algo falla, no cambia nada. La clave de la IA de
        este dispositivo se conserva.
      </p>
      {err && <div className={s.err}>{err}</div>}
    </Modal>
  );
}

export function BackupView() {
  const toast = useToast();
  const [info, setInfo] = useState<StorageInfo | null>(null);
  const [withTemplate, setWithTemplate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [parsed, setParsed] = useState<ParsedBackup | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const own = useLiveQuery(() => getOwnTemplate(), []);
  const last = useLiveQuery(() => getSetting<string>('lastBackup'), []);
  const refresh = () => void storageInfo().then(setInfo);
  useEffect(refresh, []);

  const exportBackup = async () => {
    setBusy(true);
    try {
      const zip = await buildBackup({ includeTemplate: withTemplate });
      download(zip, backupFileName(), 'application/zip');
      await setSetting('lastBackup', new Date().toISOString());
      toast('Respaldo generado. Guárdalo fuera del teléfono (correo, nube).');
    } catch (e) {
      toast(`No se pudo generar el respaldo: ${storageErrorText(e)}`, true);
    } finally {
      setBusy(false);
    }
  };

  const open = async (f: File | undefined) => {
    if (!f) return;
    try {
      setParsed(await readBackup(new Uint8Array(await f.arrayBuffer())));
    } catch (e) {
      toast(`Respaldo no válido: ${e instanceof Error ? e.message : String(e)}`, true);
    }
  };

  const used = info && info.quota ? info.usage / info.quota : 0;
  return (
    <>
      <div className={s.head}>
        <div>
          <h1>Respaldo</h1>
          <p>Tus datos viven solo en este dispositivo: respáldalos con frecuencia.</p>
        </div>
      </div>

      <section className={s.card}>
        <h2>Respaldo completo</h2>
        <p>
          Un archivo ZIP con todas las giras, facturas, documentos originales, tipos de cambio y
          fondos. La clave de la IA nunca se incluye.
        </p>
        <p className={s.muted} data-testid="last-backup">
          Último respaldo: {last ? new Date(last).toLocaleString('es') : 'nunca'}
        </p>
        {own && (
          <label className={s.row} style={{ gap: 8, marginBottom: 8 }}>
            <input
              type="checkbox"
              checked={withTemplate}
              onChange={(e) => setWithTemplate(e.target.checked)}
            />
            <span>Incluir mi plantilla ITF original («{own.name}»)</span>
          </label>
        )}
        <button
          type="button"
          className={s.primary}
          disabled={busy}
          onClick={() => void exportBackup()}
        >
          ⇩ Descargar respaldo
        </button>
      </section>

      <section className={s.card}>
        <h2>Restaurar o importar</h2>
        <p>
          Elige un respaldo de esta app o de la <b>versión anterior</b> (el prototipo en un solo
          archivo HTML). Antes de aplicar verás qué se agrega, qué se reemplaza y qué se borra.
        </p>
        <button type="button" className={s.btn} onClick={() => input.current?.click()}>
          ⇧ Elegir respaldo (.zip)
        </button>
        <input
          ref={input}
          type="file"
          hidden
          accept=".zip,application/zip"
          data-testid="restore-input"
          onChange={(e) => {
            void open(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </section>

      <section className={s.card}>
        <h2>Espacio en este dispositivo</h2>
        {info ? (
          <>
            <p data-testid="storage-usage">
              Espacio usado: <b>{mb(info.usage)}</b> de {mb(info.quota)} ({Math.round(used * 100)}{' '}
              %).
            </p>
            {used > 0.8 && (
              <div className={s.err}>
                Queda poco espacio. Descarga un respaldo y elimina giras antiguas para liberar
                espacio.
              </div>
            )}
            <p>
              Almacenamiento persistente:{' '}
              <b>
                {info.persisted
                  ? 'activado'
                  : 'no activado (el navegador podría borrar datos si falta espacio)'}
              </b>
            </p>
            {!info.persisted && (
              <button
                type="button"
                className={s.btn}
                onClick={() => void requestPersistence().then(refresh)}
              >
                Pedir almacenamiento persistente
              </button>
            )}
          </>
        ) : (
          <p className={s.muted}>Este navegador no informa el espacio usado.</p>
        )}
      </section>

      {parsed && <RestoreDialog backup={parsed} onClose={() => setParsed(null)} />}
    </>
  );
}
