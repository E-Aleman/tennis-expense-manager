import { useEffect, useState } from 'react';
import { requestPersistence, storageInfo, type StorageInfo } from '../../storage/repo.ts';
import s from '../ui.module.css';

const mb = (n: number) => `${(n / 1048576).toFixed(1)} MB`;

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
