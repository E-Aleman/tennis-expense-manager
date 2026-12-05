import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { readCoaches } from '../../excel/itf.ts';
import { readZip } from '../../excel/zip.ts';
import { storageErrorText } from '../../storage/db.ts';
import { getOwnTemplate, setOwnTemplate } from '../../storage/liquidation-repo.ts';
import { requestPersistence, storageInfo, type StorageInfo } from '../../storage/repo.ts';
import { useToast } from '../toast.tsx';
import s from '../ui.module.css';

const mb = (n: number) => `${(n / 1048576).toFixed(1)} MB`;

/**
 * La plantilla publicada no trae la lista de entrenadores. Quien tenga la plantilla ORIGINAL de la
 * ITF puede cargarla aquí: se guarda solo en este dispositivo y se usa al exportar.
 */
function OwnTemplateCard() {
  const toast = useToast();
  const own = useLiveQuery(() => getOwnTemplate(), []);
  const load = async (f: File | undefined) => {
    if (!f) return;
    try {
      const data = await f.arrayBuffer();
      const ents = readZip(new Uint8Array(data));
      if (!ents.some((e) => e.name === 'xl/worksheets/sheet1.xml'))
        throw new Error('no parece un libro de Excel (.xlsx)');
      const n = readCoaches(new Uint8Array(data)).length;
      await setOwnTemplate({ name: f.name, data, savedAt: new Date().toISOString() });
      toast(`Plantilla guardada en este dispositivo (${n} entrenadores en la lista)`);
    } catch (e) {
      toast(
        `No se pudo usar esa plantilla: ${e instanceof Error ? e.message : storageErrorText(e)}`,
        true,
      );
    }
  };
  return (
    <section className={s.card}>
      <h2>Plantilla ITF</h2>
      <p>
        Para proteger datos personales, la plantilla que viene con la app <b>no incluye</b> la lista
        de entrenadores. Si tienes la plantilla original de la ITF, puedes cargarla: se guarda solo
        en este dispositivo y se usará al exportar (el código del entrenador se completará solo).
      </p>
      <p data-testid="own-template">
        En uso:{' '}
        <b>
          {own ? `tu plantilla «${own.name}»` : 'plantilla incluida (sin lista de entrenadores)'}
        </b>
      </p>
      <div className={s.row}>
        <label className={s.btn}>
          Cargar mi plantilla original (.xlsx)
          <input
            type="file"
            hidden
            accept=".xlsx"
            onChange={(e) => void load(e.target.files?.[0])}
          />
        </label>
        {own && (
          <button type="button" className={s.danger} onClick={() => void setOwnTemplate(null)}>
            Volver a la incluida
          </button>
        )}
      </div>
    </section>
  );
}

export function SettingsView() {
  const [info, setInfo] = useState<StorageInfo | null>(null);
  const refresh = () => void storageInfo().then(setInfo);
  useEffect(refresh, []);
  return (
    <>
      <div className={s.head}>
        <div>
          <h1>Ajustes</h1>
          <p>Almacenamiento y privacidad</p>
        </div>
      </div>
      <section className={s.card}>
        <h2>Dónde se guardan tus datos</h2>
        <p>
          Todo queda en este navegador y en este dispositivo (IndexedDB). Nada se envía a internet.
          Si borras los datos del navegador o cambias de navegador no verás tus registros: usa el
          respaldo (fase 3) para trasladarlos.
        </p>
        {info ? (
          <>
            <p data-testid="storage-usage">
              Espacio usado: <b>{mb(info.usage)}</b> de {mb(info.quota)} disponibles.
            </p>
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
      <OwnTemplateCard />
      <section className={s.card}>
        <h2>Lectura de facturas</h2>
        <p>
          La lectura es local (OCR en el dispositivo, sin internet). La lectura opcional con IA
          llegará en una fase posterior y estará apagada por defecto.
        </p>
      </section>
    </>
  );
}

export function SoonView({ title, phase }: { title: string; phase: number }) {
  return (
    <>
      <div className={s.head}>
        <h1>{title}</h1>
      </div>
      <div className={`${s.card} ${s.empty}`}>Disponible en la fase {phase}.</div>
    </>
  );
}
