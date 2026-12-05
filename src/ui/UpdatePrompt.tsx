import { useRegisterSW } from 'virtual:pwa-register/react';
import styles from './App.module.css';

/** Avisa cuando la app queda lista sin conexión o hay una versión nueva. Nunca recarga sin permiso. */
export function UpdatePrompt() {
  const {
    offlineReady: [offlineReady, setOfflineReady],
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW();

  if (!offlineReady && !needRefresh) return null;

  return (
    <div className={styles.toast} role="status" aria-live="polite">
      <span>
        {needRefresh ? 'Hay una versión nueva disponible.' : 'Lista para usarse sin conexión.'}
      </span>
      {needRefresh && (
        <button
          type="button"
          className={styles.btnPrimary}
          onClick={() => void updateServiceWorker(true)}
        >
          Actualizar
        </button>
      )}
      <button
        type="button"
        className={styles.btnGhost}
        onClick={() => {
          setOfflineReady(false);
          setNeedRefresh(false);
        }}
      >
        Cerrar
      </button>
    </div>
  );
}
