import { useEffect, useState, type ReactNode } from 'react';
import { COUNTRIES } from '../domain/geo.ts';
import {
  activeProfile,
  checkPin,
  createProfile,
  enterProfile,
  hasLegacyData,
  listProfiles,
  validPin,
  type Profile,
} from '../storage/profiles.ts';
import styles from './App.module.css';
import ui from './ui.module.css';

/** Recarga para que la app abra la base de datos del perfil elegido. */
const reload = () => location.reload();

function Shell({ children }: { children: ReactNode }) {
  return (
    <main id="main" className={styles.gate}>
      <div className={styles.brand}>
        <span className={styles.logo} aria-hidden="true" />
        <span>
          <b>Kambira</b>
          <small>Viáticos de gira</small>
        </span>
      </div>
      <section className={`${ui.card} ${styles.gateCard}`}>{children}</section>
      <p className={ui.muted}>
        Cada perfil guarda sus giras y facturas solo en este aparato, separadas de los demás. No hay
        cuentas en internet.
      </p>
    </main>
  );
}

export function NewProfile({ first, onCancel }: { first: boolean; onCancel?: () => void }) {
  const [name, setName] = useState('');
  const [country, setCountry] = useState('');
  const [pin, setPin] = useState('');
  const [pin2, setPin2] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [legacy, setLegacy] = useState(false);
  useEffect(() => {
    if (first) void hasLegacyData().then(setLegacy);
  }, [first]);

  const save = async () => {
    if (pin && !validPin(pin)) return setErr('El PIN debe tener de 4 a 8 números.');
    if (pin !== pin2) return setErr('Los dos PIN no coinciden.');
    setBusy(true);
    try {
      const p = await createProfile({ name, country, ...(pin ? { pin } : {}) });
      enterProfile(p.id);
      reload();
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <h1 className={styles.h1}>{first ? 'Crea tu perfil' : 'Nuevo perfil'}</h1>
      {legacy && (
        <p className={ui.note} data-testid="legacy-note">
          Tus giras y facturas actuales quedarán en este perfil.
        </p>
      )}
      <label className={ui.field}>
        <span>Nombre del entrenador (como va en el formulario ITF)</span>
        <input
          className={ui.input}
          value={name}
          onChange={(e) => setName(e.target.value)}
          autoComplete="name"
          required
        />
      </label>
      <label className={ui.field}>
        <span>País predeterminado</span>
        <select className={ui.input} value={country} onChange={(e) => setCountry(e.target.value)}>
          <option value="">— Ninguno —</option>
          {COUNTRIES.map((c) => (
            <option key={c.iso3} value={c.iso3}>
              {c.es}
            </option>
          ))}
        </select>
      </label>
      <label className={ui.field}>
        <span>PIN (opcional, de 4 a 8 números)</span>
        <input
          className={ui.input}
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
          inputMode="numeric"
          type="password"
          autoComplete="new-password"
          maxLength={8}
        />
      </label>
      {pin && (
        <label className={ui.field}>
          <span>Repite el PIN</span>
          <input
            className={ui.input}
            value={pin2}
            onChange={(e) => setPin2(e.target.value.replace(/\D/g, ''))}
            inputMode="numeric"
            type="password"
            autoComplete="new-password"
            maxLength={8}
          />
        </label>
      )}
      <p className={ui.muted}>
        Usa un PIN si otras personas usan este celular o computadora. Si lo olvidas no se puede
        recuperar: guarda respaldos.
      </p>
      {err && (
        <p className={ui.err} role="alert">
          {err}
        </p>
      )}
      <div className={ui.row}>
        <button type="submit" className={ui.primary} disabled={busy}>
          {first ? 'Crear perfil y entrar' : 'Crear perfil'}
        </button>
        {onCancel && (
          <button type="button" className={ui.btn} onClick={onCancel}>
            Volver
          </button>
        )}
      </div>
    </form>
  );
}

function Unlock({ p, onBack }: { p: Profile; onBack: () => void }) {
  const [pin, setPin] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    if (await checkPin(p, pin)) {
      enterProfile(p.id);
      reload();
    } else {
      setErr('PIN incorrecto.');
      setPin('');
      setBusy(false);
    }
  };
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void go();
      }}
    >
      <h1 className={styles.h1}>Hola, {p.name}</h1>
      <label className={ui.field}>
        <span>PIN</span>
        <input
          className={ui.input}
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
          inputMode="numeric"
          type="password"
          autoComplete="current-password"
          maxLength={8}
          autoFocus
        />
      </label>
      {err && (
        <p className={ui.err} role="alert">
          {err}
        </p>
      )}
      <div className={ui.row}>
        <button type="submit" className={ui.primary} disabled={busy || !pin}>
          Entrar
        </button>
        <button type="button" className={ui.btn} onClick={onBack}>
          Otro perfil
        </button>
      </div>
    </form>
  );
}

/**
 * Antes de la app: crear el primer perfil, elegir perfil o desbloquear con PIN.
 * Con un perfil abierto muestra la app tal cual.
 */
export function ProfileGate({ children }: { children: ReactNode }) {
  const [profiles] = useState(listProfiles);
  const [open] = useState(activeProfile);
  const [pick, setPick] = useState<Profile | null>(null);
  const [adding, setAdding] = useState(false);

  if (open) return <>{children}</>;
  if (!profiles.length)
    return (
      <Shell>
        <NewProfile first />
      </Shell>
    );
  if (adding)
    return (
      <Shell>
        <NewProfile first={false} onCancel={() => setAdding(false)} />
      </Shell>
    );
  if (pick)
    return (
      <Shell>
        <Unlock p={pick} onBack={() => setPick(null)} />
      </Shell>
    );
  return (
    <Shell>
      <h1 className={styles.h1}>¿Quién eres?</h1>
      <ul className={styles.profiles}>
        {profiles.map((p) => (
          <li key={p.id}>
            <button
              type="button"
              className={ui.btn}
              onClick={() => {
                if (p.pin) setPick(p);
                else {
                  enterProfile(p.id);
                  reload();
                }
              }}
            >
              <span aria-hidden="true">👤</span> {p.name}
              {p.pin && <small> · con PIN</small>}
            </button>
          </li>
        ))}
      </ul>
      <button type="button" className={ui.primary} onClick={() => setAdding(true)}>
        ＋ Nuevo perfil
      </button>
    </Shell>
  );
}
