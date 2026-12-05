import { useEffect } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import styles from './App.module.css';

/** Avisa cuando la app queda lista sin conexión o hay una versión nueva. Nunca recarga sin permiso. */
export function UpdatePrompt() {
  const {
    offlineReady: [offlineReady, setOfflineReady],
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW();

  // El aviso «lista sin conexión» es informativo: se cierra solo para no tapar la pantalla.
  useEffect(() => {
    if (!offlineReady || needRefresh) return;
    const t = setTimeout(() => setOfflineReady(false), 5000);
    return () => clearTimeout(t);
  }, [offlineReady, needRefresh, setOfflineReady]);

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
          onClick={() => {
            void updateServiceWorker(true);
            // Si el navegador ya activó la versión nueva (o no deja que el service worker controle
            // la página), no llega el aviso de recarga: se recarga igual para que el botón funcione.
            setTimeout(() => location.reload(), 2500);
          }}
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
