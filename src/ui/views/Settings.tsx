import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { testKey } from '../../ai/claude.ts';
import { getAiSettings, maskKey, setAiSettings } from '../../ai/settings.ts';
import { readCoaches } from '../../excel/itf.ts';
import { resetAiBlock } from '../../services/queue.ts';
import { readZip } from '../../excel/zip.ts';
import { storageErrorText } from '../../storage/db.ts';
import { getOwnTemplate, setOwnTemplate } from '../../storage/liquidation-repo.ts';
import { COUNTRIES } from '../../domain/geo.ts';
import {
  activeProfile,
  deleteProfile,
  profileById,
  setProfilePin,
  updateProfile,
  validPin,
} from '../../storage/profiles.ts';
import { requestPersistence, storageInfo, type StorageInfo } from '../../storage/repo.ts';
import { useToast } from '../toast.tsx';
import s from '../ui.module.css';

const mb = (n: number) => `${(n / 1048576).toFixed(1)} MB`;

/** Perfil del entrenador: nombre, país, PIN y borrado del perfil con todos sus datos. */
function ProfileCard() {
  const toast = useToast();
  const [p, setP] = useState(activeProfile);
  const [name, setName] = useState(p?.name ?? '');
  const [country, setCountry] = useState(p?.country ?? '');
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  if (!p) return null;
  const refresh = () => setP(profileById(p.id));

  const save = () => {
    try {
      updateProfile(p.id, { name, country });
      refresh();
      setErr('');
      toast('Perfil guardado');
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    }
  };
  const savePin = async (v: string) => {
    if (v && !validPin(v)) return setErr('El PIN debe tener de 4 a 8 números.');
    await setProfilePin(p.id, v);
    setPin('');
    setErr('');
    refresh();
    toast(v ? 'PIN guardado' : 'PIN quitado');
  };
  const remove = async () => {
    const typed = prompt(
      `Se borrarán de este aparato TODAS las giras, facturas y archivos de «${p.name}». ` +
        'No se puede deshacer (exporta un respaldo antes). Escribe el nombre del perfil para confirmar:',
    );
    if (typed?.trim().toLowerCase() !== p.name.toLowerCase()) return;
    await deleteProfile(p.id);
    location.reload();
  };

  return (
    <section className={s.card} data-testid="profile-card">
      <h2>Tu perfil</h2>
      <p className={s.muted}>
        Las giras nuevas llevan este nombre (celda C4) y este país. Otros entrenadores pueden crear
        su propio perfil en este aparato con «Cambiar perfil»; cada uno ve solo sus datos.
      </p>
      <div className={s.grid}>
        <label className={s.field}>
          <span>Nombre del entrenador</span>
          <input className={s.input} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className={s.field}>
          <span>País predeterminado</span>
          <select className={s.input} value={country} onChange={(e) => setCountry(e.target.value)}>
            <option value="">— Ninguno —</option>
            {COUNTRIES.map((c) => (
              <option key={c.iso3} value={c.iso3}>
                {c.es}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className={s.row}>
        <button type="button" className={s.primary} onClick={save}>
          Guardar perfil
        </button>
      </div>
      <h3>PIN</h3>
      <p className={s.muted}>
        {p.pin
          ? 'Tu perfil pide PIN al abrir la app. Evita que otra persona lo abra desde aquí; no cifra los datos.'
          : 'Sin PIN: cualquiera que use este aparato puede abrir tu perfil.'}
      </p>
      <div className={s.row}>
        <label className={s.field}>
          <span>{p.pin ? 'PIN nuevo' : 'PIN (4 a 8 números)'}</span>
          <input
            className={s.input}
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
            inputMode="numeric"
            type="password"
            autoComplete="new-password"
            maxLength={8}
          />
        </label>
        <button type="button" className={s.btn} disabled={!pin} onClick={() => void savePin(pin)}>
          {p.pin ? 'Cambiar PIN' : 'Poner PIN'}
        </button>
        {p.pin && (
          <button type="button" className={s.btn} onClick={() => void savePin('')}>
            Quitar PIN
          </button>
        )}
      </div>
      {err && (
        <p className={s.err} role="alert">
          {err}
        </p>
      )}
      <h3>Borrar perfil</h3>
      <button type="button" className={s.danger} onClick={() => void remove()}>
        Borrar este perfil y todos sus datos
      </button>
    </section>
  );
}

/** Lectura opcional con Claude: apagada por defecto, con la clave del propio usuario. */
function AiCard() {
  const toast = useToast();
  const saved = useLiveQuery(() => getAiSettings(), []);
  const [key, setKey] = useState<string | null>(null);
  const [on, setOn] = useState<boolean | null>(null);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const k = key ?? saved?.key ?? '';
  const active = on ?? saved?.on ?? false;

  const test = async () => {
    setStatus({ ok: true, text: 'Probando…' });
    try {
      await testKey(k.trim());
      setStatus({ ok: true, text: '✓ La clave funciona.' });
    } catch (e) {
      setStatus({ ok: false, text: `No funcionó: ${e instanceof Error ? e.message : 'error'}` });
    }
  };
  const save = async () => {
    if (active && !k.trim())
      return setStatus({ ok: false, text: 'Pega tu clave para activar la IA.' });
    try {
      await setAiSettings({ on: active, key: k.trim() });
      resetAiBlock();
      setKey(null);
      setOn(null);
      toast(active ? 'Lectura con IA activada' : 'Lectura con IA desactivada');
    } catch (e) {
      setStatus({ ok: false, text: `No se guardó: ${storageErrorText(e)}` });
    }
  };

  return (
    <section className={s.card} aria-labelledby="ai-title">
      <h2 id="ai-title">Lectura de facturas con IA (opcional)</h2>
      <p>
        Por defecto las facturas se leen <b>en este dispositivo</b>, sin internet. Si quieres,
        puedes activar la lectura con Claude (Anthropic): es más precisa con monedas, PDF y fotos
        difíciles.
      </p>
      <div className={s.warn}>
        <b>Privacidad y costo.</b> Con la IA activada, la imagen o el PDF de cada factura se envía a
        Anthropic para leerla (solo el documento, nunca tus otros datos). Necesitas tu propia clave
        de API (console.anthropic.com); cada factura cuesta aproximadamente 1 a 3 centavos de dólar
        en esa cuenta. La clave se guarda solo en este dispositivo y no se incluye en los respaldos.
        Sin internet, o si la IA falla, se usa automáticamente la lectura local.
      </div>
      <label className={s.row} style={{ gap: 8 }}>
        <input type="checkbox" checked={active} onChange={(e) => setOn(e.target.checked)} />
        <span>Usar IA para leer las facturas cuando haya internet</span>
      </label>
      <label className={s.field} style={{ marginTop: 8 }}>
        <span>
          Clave de API de Anthropic{' '}
          {saved?.key && key === null ? `(guardada: ${maskKey(saved.key)})` : ''}
        </span>
        <input
          className={s.input}
          type="password"
          autoComplete="off"
          spellCheck={false}
          value={k}
          placeholder="sk-ant-…"
          onChange={(e) => setKey(e.target.value)}
        />
      </label>
      <div className={s.row} style={{ marginTop: 8 }}>
        <button type="button" className={s.btn} disabled={!k.trim()} onClick={() => void test()}>
          Probar clave
        </button>
        <button type="button" className={s.primary} onClick={() => void save()}>
          Guardar
        </button>
        {saved?.key && (
          <button
            type="button"
            className={s.danger}
            onClick={() =>
              void setAiSettings({ on: false, key: '' }).then(() => {
                setKey(null);
                setOn(null);
                toast('Clave borrada de este dispositivo');
              })
            }
          >
            Borrar clave
          </button>
        )}
      </div>
      {status && (
        <div className={status.ok ? s.ok : s.err} role="status">
          {status.text}
        </div>
      )}
    </section>
  );
}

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
          <p>Perfil, almacenamiento y privacidad</p>
        </div>
      </div>
      <ProfileCard />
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
      <AiCard />
      <section className={s.card} aria-labelledby="about-title">
        <h2 id="about-title">Acerca de Kambira</h2>
        <p data-testid="app-version">
          Versión <b>{__APP_VERSION__}</b> · Código abierto (licencia MIT):{' '}
          <a
            href="https://github.com/E-Aleman/tennis-expense-manager"
            target="_blank"
            rel="noreferrer"
          >
            github.com/E-Aleman/tennis-expense-manager
          </a>
        </p>
        <p className={s.muted}>
          Sin cuentas, sin servidor, sin analítica ni telemetría. Tus facturas nunca salen de este
          dispositivo, salvo que actives la lectura con IA.
        </p>
      </section>
    </>
  );
}
