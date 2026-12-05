import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ErrorBoundary } from '../../src/ui/ErrorBoundary.tsx';

function Boom(): never {
  throw new Error('fallo de prueba');
}

describe('ErrorBoundary', () => {
  it('muestra un aviso claro en lugar de dejar la pantalla en blanco', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <ErrorBoundary>
        <Boom />
      </ErrorBoundary>,
    );
    expect(screen.getByRole('alert')).toHaveTextContent('Algo salió mal');
    expect(screen.getByRole('alert')).toHaveTextContent('Tus datos siguen guardados');
    expect(screen.getByRole('button', { name: 'Recargar' })).toBeInTheDocument();
    spy.mockRestore();
  });

  it('sin errores muestra el contenido normal', () => {
    render(
      <ErrorBoundary>
        <p>todo bien</p>
      </ErrorBoundary>,
    );
    expect(screen.getByText('todo bien')).toBeInTheDocument();
  });
});
