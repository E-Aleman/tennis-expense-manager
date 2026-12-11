import { useEffect, useState } from 'react';
import { statusOf } from '../domain/rules.ts';
import { storageErrorText } from '../storage/db.ts';
import { activeProfile, leaveProfile } from '../storage/profiles.ts';
import { probeStorage, requestPersistence } from '../storage/repo.ts';
import styles from './App.module.css';
import { setCurrentTour, useCurrentTourId, useFunds, useInvoices, useTours } from './hooks.ts';
import { ErrorBoundary } from './ErrorBoundary.tsx';
import { ToastProvider } from './toast.tsx';
import ui from './ui.module.css';
import { UpdatePrompt } from './UpdatePrompt.tsx';
import { useOnline } from './useOnline.ts';
import { VIEWS, viewFromHash, type ViewId } from './views.ts';
import { BackupView } from './views/Backup.tsx';
import { BaseView } from './views/Base.tsx';
import { ExportView } from './views/Export.tsx';
import { FundsView } from './views/Funds.tsx';
import { RatesView } from './views/Rates.tsx';
import { HomeView } from './views/Home.tsx';
import { InboxView } from './views/Inbox.tsx';
import { SettingsView } from './views/Settings.tsx';
import { TourForm, ToursView } from './views/Tours.tsx';
import { UploadView } from './views/Upload.tsx';

/** Vistas que trabajan sobre la gira activa. */
const NEEDS_TOUR: readonly ViewId[] = [
  'inicio',
  'cargar',
  'bandeja',
  'tasas',
  'fondos',
  'exportar',
];

export function App() {
  const [view, setView] = useState<ViewId>(() => viewFromHash(location.hash));
  const [storageError, setStorageError] = useState('');
  const [newTour, setNewTour] = useState(false);
  const online = useOnline();
  const [profile] = useState(activeProfile);
  const tours = useTours();
  const currentId = useCurrentTourId();
  const all = useInvoices();
  const funds = useFunds(currentId);
  const tour = tours?.find((t) => t.id === currentId) ?? null;
  const invoices = (all ?? []).filter((e) => e.tourId === currentId);
  const pending = invoices.filter((e) => statusOf(e, all ?? []) !== 'validated').length;

  useEffect(() => {
    const onHash = () => {
      setView(viewFromHash(location.hash));
      document.getElementById('main')?.focus();
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // En el celular el menú se desplaza: la sección activa siempre queda a la vista.
  useEffect(() => {
    document
      .querySelector('nav [aria-current="page"]')
      ?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [view]);

  useEffect(() => {
    probeStorage()
      .then(() => requestPersistence())
      .catch((e: unknown) => setStorageError(storageErrorText(e)));
  }, []);

  const loading = tours === undefined || all === undefined || currentId === undefined;

  const body = () => {
    if (loading) return <div className={ui.empty}>Cargando…</div>;
    if (NEEDS_TOUR.includes(view) && !tour)
      return (
        <div className={`${ui.card} ${ui.empty}`}>
          <h1 className={styles.h1}>Bienvenido</h1>
          <p>Crea tu primera gira para empezar a cargar facturas.</p>
          <button type="button" className={ui.primary} onClick={() => setNewTour(true)}>
            ＋ Nueva gira
          </button>
        </div>
      );
    switch (view) {
      case 'inicio':
        return tour && <HomeView tour={tour} invoices={invoices} all={all} />;
      case 'cargar':
        return tour && <UploadView tour={tour} />;
      case 'bandeja':
        return tour && <InboxView tour={tour} invoices={invoices} all={all} />;
      case 'base':
        return <BaseView all={all} tours={tours} currentTourId={currentId} />;
      case 'giras':
        return <ToursView tours={tours} currentId={currentId} />;
      case 'ajustes':
        return <SettingsView />;
      case 'tasas':
        return tour && <RatesView tour={tour} invoices={invoices} />;
      case 'fondos':
        return tour && <FundsView tour={tour} invoices={invoices} funds={funds ?? []} />;
      case 'exportar':
        return tour && <ExportView tour={tour} invoices={invoices} funds={funds ?? []} />;
      case 'respaldo':
        return <BackupView />;
    }
  };

  return (
    <ToastProvider>
      <div className={styles.app}>
        <a className={styles.skip} href="#main">
          Saltar al contenido
        </a>
        <aside className={styles.side}>
          <div className={styles.brand}>
            <span className={styles.logo} aria-hidden="true" />
            <span>
              <b>Kambira</b>
              <small>Viáticos de gira</small>
            </span>
          </div>
          {profile && (
            <div className={styles.who} data-testid="who">
              <span aria-hidden="true">👤</span>
              <b>{profile.name}</b>
              <button
                type="button"
                onClick={() => {
                  leaveProfile();
                  location.reload();
                }}
              >
                Cambiar perfil
              </button>
            </div>
          )}
          {tours && tours.length > 0 && (
            <label className={styles.tourSel}>
              <span>Gira activa</span>
              <select value={currentId ?? ''} onChange={(e) => void setCurrentTour(e.target.value)}>
                {tours.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          <nav aria-label="Secciones">
            <ul className={styles.nav}>
              {VIEWS.map((v) => (
                <li key={v.id}>
                  <a
                    href={`#/${v.id}`}
                    className={v.id === view ? styles.navOn : undefined}
                    aria-current={v.id === view ? 'page' : undefined}
                  >
                    {v.label}
                    {v.id === 'bandeja' && pending > 0 && (
                      <span className={styles.count} aria-label={`${pending} por revisar`}>
                        {pending}
                      </span>
                    )}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
          <p className={styles.sideNote}>
            Tus facturas se quedan en este dispositivo. Funciona sin internet.
          </p>
        </aside>

        <main id="main" className={styles.main} tabIndex={-1}>
          {storageError && (
            <div className={ui.err} role="alert">
              <b>No se pueden guardar datos.</b> {storageError} Mientras veas este aviso, nada de lo
              que registres quedará guardado.
            </div>
          )}
          {!online && (
            <p className={styles.offline} role="status">
              Sin conexión: todo sigue funcionando en este dispositivo.
            </p>
          )}
          {/* Un error en una vista no tumba el menú; cambiar de sección lo reinicia. */}
          <ErrorBoundary key={view}>{body()}</ErrorBoundary>
        </main>
        {newTour && <TourForm tour={null} onClose={() => setNewTour(false)} />}
        <UpdatePrompt />
      </div>
    </ToastProvider>
  );
}
