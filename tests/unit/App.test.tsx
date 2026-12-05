import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

vi.mock('virtual:pwa-register/react', () => ({
  useRegisterSW: () => ({
    offlineReady: [false, () => {}],
    needRefresh: [false, () => {}],
    updateServiceWorker: async () => {},
  }),
}));

const { App } = await import('../../src/ui/App.tsx');

describe('App', () => {
  it('muestra la navegación con todas las secciones y marca Inicio', () => {
    render(<App />);
    const nav = screen.getByRole('navigation', { name: 'Secciones' });
    expect(nav).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Inicio');
    expect(screen.getByRole('link', { name: 'Inicio' })).toHaveAttribute('aria-current', 'page');
  });
});
