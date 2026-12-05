import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import type { Fund, Invoice, RateEntry, StoredFileMeta, Tour } from '../domain/types.ts';
import { getDB } from '../storage/db.ts';
import { getFile, setSetting } from '../storage/repo.ts';

export function useRates(): RateEntry[] | undefined {
  return useLiveQuery(() => getDB().rates.orderBy('[currency+date]').toArray(), []);
}

export function useFunds(tourId: string | null | undefined): Fund[] | undefined {
  return useLiveQuery(
    () =>
      tourId
        ? getDB().funds.where('tourId').equals(tourId).sortBy('date')
        : Promise.resolve([] as Fund[]),
    [tourId],
  );
}

export function useTours(): Tour[] | undefined {
  return useLiveQuery(() => getDB().tours.orderBy('createdAt').toArray(), []);
}

export function useCurrentTourId(): string | null | undefined {
  return useLiveQuery(async () => {
    const v = (await getDB().settings.get('currentTour'))?.value as string | null | undefined;
    if (v && (await getDB().tours.get(v))) return v;
    return (await getDB().tours.orderBy('createdAt').first())?.id ?? null;
  }, []);
}

export const setCurrentTour = (id: string): Promise<void> => setSetting('currentTour', id);

export function useInvoices(tourId?: string | null): Invoice[] | undefined {
  return useLiveQuery(
    () =>
      tourId === undefined
        ? getDB().invoices.toArray()
        : tourId
          ? getDB().invoices.where('tourId').equals(tourId).toArray()
          : Promise.resolve([] as Invoice[]),
    [tourId],
  );
}

/** Metadatos de todos los archivos (sin los bytes). */
export function useFileMetas(): Record<string, StoredFileMeta> | undefined {
  return useLiveQuery(async () => {
    const out: Record<string, StoredFileMeta> = {};
    await getDB().files.each((f) => {
      out[f.id] = {
        id: f.id,
        name: f.name,
        type: f.type,
        size: f.size,
        sha256: f.sha256,
        createdAt: f.createdAt,
      };
    });
    return out;
  }, []);
}

/** URL temporal (blob:) del archivo original; se libera al desmontar. */
export function useFileUrl(
  fileId: string | undefined,
): { url: string; type: string; name: string } | null {
  const [v, setV] = useState<{ id: string; url: string; type: string; name: string } | null>(null);
  useEffect(() => {
    let url = '';
    let alive = true;
    if (fileId)
      void getFile(fileId).then((f) => {
        if (!f || !alive) return;
        url = URL.createObjectURL(new Blob([f.data], { type: f.type }));
        setV({ id: fileId, url, type: f.type, name: f.name });
      });
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [fileId]);
  // Solo vale si corresponde al archivo pedido (al cambiar de archivo no se muestra el anterior).
  return v && v.id === fileId ? v : null;
}

export function useMedia(query: string): boolean {
  const [m, setM] = useState(() => typeof matchMedia !== 'undefined' && matchMedia(query).matches);
  useEffect(() => {
    const mq = matchMedia(query);
    const on = () => setM(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return m;
}

export function download(
  data: Uint8Array | Blob,
  name: string,
  type = 'application/octet-stream',
): void {
  const blob = data instanceof Blob ? data : new Blob([data as Uint8Array<ArrayBuffer>], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  setTimeout(() => {
    URL.revokeObjectURL(a.href);
    a.remove();
  }, 4000);
}
