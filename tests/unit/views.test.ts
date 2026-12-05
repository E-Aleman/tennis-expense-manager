import { describe, expect, it } from 'vitest';
import { VIEWS, viewFromHash } from '../../src/ui/views.ts';

describe('viewFromHash', () => {
  it('devuelve Inicio cuando no hay hash o no es válido', () => {
    expect(viewFromHash('')).toBe('inicio');
    expect(viewFromHash('#/no-existe')).toBe('inicio');
  });

  it('reconoce todas las vistas con y sin barra', () => {
    for (const v of VIEWS) {
      expect(viewFromHash(`#/${v.id}`)).toBe(v.id);
      expect(viewFromHash(`#${v.id}`)).toBe(v.id);
    }
  });
});
