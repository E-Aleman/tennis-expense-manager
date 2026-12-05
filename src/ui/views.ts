export const VIEWS = [
  { id: 'inicio', label: 'Inicio' },
  { id: 'cargar', label: 'Cargar' },
  { id: 'bandeja', label: 'Bandeja' },
  { id: 'base', label: 'Base' },
  { id: 'tasas', label: 'Tipos de cambio' },
  { id: 'fondos', label: 'Fondos' },
  { id: 'exportar', label: 'Exportar' },
  { id: 'giras', label: 'Giras' },
  { id: 'respaldo', label: 'Respaldo' },
  { id: 'ajustes', label: 'Ajustes' },
] as const;

export type ViewId = (typeof VIEWS)[number]['id'];

export const isViewId = (v: string): v is ViewId => VIEWS.some((x) => x.id === v);

/** Vista a partir del hash de la URL (#/base → 'base'); por defecto, Inicio. */
export function viewFromHash(hash: string): ViewId {
  const id = hash.replace(/^#\/?/, '');
  return isViewId(id) ? id : 'inicio';
}
