import { Component, type ErrorInfo, type ReactNode } from 'react';
import s from './ui.module.css';

interface State {
  error: Error | null;
}

/**
 * Si una pantalla falla de forma inesperada, se muestra un aviso claro en lugar de dejar la app en
 * blanco. Los datos siguen guardados en el dispositivo: recargar no borra nada.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  override state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    // Solo en la consola del propio dispositivo; nunca se envía a ningún servidor.
    console.error('Error en la interfaz:', error, info.componentStack);
  }

  override render(): ReactNode {
    if (!this.state.error) return this.props.children;
    return (
      <div className={s.card} role="alert" style={{ margin: 24, maxWidth: 640 }}>
        <h1 style={{ marginTop: 0 }}>Algo salió mal</h1>
        <p>
          Esta pantalla tuvo un error inesperado.{' '}
          <b>Tus datos siguen guardados en este dispositivo</b>: recargar no borra nada.
        </p>
        <p className={s.muted}>Detalle: {this.state.error.message}</p>
        <div className={s.row}>
          <button type="button" className={s.primary} onClick={() => location.reload()}>
            Recargar
          </button>
          <a className={s.btn} href="#/respaldo" onClick={() => this.setState({ error: null })}>
            Ir a Respaldo
          </a>
        </div>
      </div>
    );
  }
}
