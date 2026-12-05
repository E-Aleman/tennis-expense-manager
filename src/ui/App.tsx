import { useEffect, useState } from 'react';
import styles from './App.module.css';
import { UpdatePrompt } from './UpdatePrompt.tsx';
import { useOnline } from './useOnline.ts';
import { VIEWS, viewFromHash, type ViewId } from './views.ts';

export function App() {
  const [view, setView] = useState<ViewId>(() => viewFromHash(location.hash));
  const online = useOnline();

  useEffect(() => {
    const onHash = () => setView(viewFromHash(location.hash));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const current = VIEWS.find((v) => v.id === view) ?? VIEWS[0];

  return (
    <div className={styles.app}>
      <a className={styles.skip} href="#main">
        Saltar al contenido
      </a>
      <aside className={styles.side}>
        <div className={styles.brand}>
          <span className={styles.logo} aria-hidden="true" />
          <span>
            <b>Viáticos</b>
            <small>Giras de tenis</small>
          </span>
        </div>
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
        {!online && (
          <p className={styles.offline} role="status">
            Sin conexión: todo sigue funcionando en este dispositivo.
          </p>
        )}
        <h1 className={styles.h1}>{current.label}</h1>
        <section className={styles.card}>
          <p>
            Esqueleto de la versión de producción (fase 0). Las funciones del prototipo se irán
            incorporando por fases.
          </p>
        </section>
      </main>
      <UpdatePrompt />
    </div>
  );
}
