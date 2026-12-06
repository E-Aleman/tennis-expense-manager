import { useSyncExternalStore } from 'react';
import { AI_TYPES, AiError, readWithClaude } from '../ai/claude.ts';
import { getAiSettings } from '../ai/settings.ts';
import type { Tour } from '../domain/types.ts';
import { readReceiptLocal, type ReceiptRead } from '../ocr/read.ts';
import { getDB, storageErrorText } from '../storage/db.ts';
import { addInvoice, prepareFile } from '../storage/repo.ts';
import { draftFromRead, isAccepted } from './ingest.ts';

export type QueueState = 'pending' | 'processing' | 'review' | 'duplicate' | 'error';

export interface QueueItem {
  key: string;
  name: string;
  size: number;
  state: QueueState;
  progress: number;
  message: string;
  invoiceId?: string;
}

interface Job {
  item: QueueItem;
  file: File;
  tour: Tour;
}

let items: QueueItem[] = [];
const jobs: Job[] = [];
let running = false;
const listeners = new Set<() => void>();
let seq = 0;
/** Límite por archivo: una foto o PDF de factura normal pesa muy por debajo. */
export const MAX_FILE_BYTES = 40 * 1024 * 1024;
/** Motivo por el que la IA quedó desactivada en esta sesión (clave inválida, sin saldo). */
let aiBlocked = '';
export const resetAiBlock = (): void => {
  aiBlocked = '';
};

const emit = () => {
  items = [...items];
  listeners.forEach((l) => l());
};

const update = (key: string, p: Partial<QueueItem>) => {
  const i = items.findIndex((x) => x.key === key);
  const cur = items[i];
  if (i < 0 || !cur) return;
  items[i] = { ...cur, ...p };
  emit();
};

/** Agrega archivos a la cola. Los formatos no admitidos quedan en Error sin procesarse. */
export function enqueue(files: readonly File[], tour: Tour): void {
  for (const file of files) {
    const item: QueueItem = {
      key: `q${++seq}`,
      name: file.name || 'archivo',
      size: file.size,
      state: 'pending',
      progress: 0,
      message: '',
    };
    if (!isAccepted(file)) {
      item.state = 'error';
      item.message = 'Formato no admitido (usa JPG, PNG, HEIC o PDF).';
      items.push(item);
      continue;
    }
    if (file.size > MAX_FILE_BYTES) {
      item.state = 'error';
      item.message = `Archivo demasiado grande (${(file.size / 1048576).toFixed(0)} MB; máximo ${MAX_FILE_BYTES / 1048576} MB).`;
      items.push(item);
      continue;
    }
    if (file.size === 0) {
      item.state = 'error';
      item.message = 'El archivo está vacío.';
      items.push(item);
      continue;
    }
    items.push(item);
    jobs.push({ item, file, tour });
  }
  emit();
  void run();
}

async function run(): Promise<void> {
  if (running) return;
  running = true;
  try {
    for (let job = jobs.shift(); job; job = jobs.shift()) await processJob(job);
  } finally {
    running = false;
  }
}

async function processJob({ item, file, tour }: Job): Promise<void> {
  update(item.key, { state: 'processing', message: 'Guardando el original…' });
  try {
    const stored = await prepareFile(file);
    update(item.key, { message: 'Leyendo…' });
    const ctx = {
      country: tour.defaultCountry || null,
      team: tour.team,
      tourStart: tour.startDate || null,
      tourEnd: tour.endDate || null,
    };
    let read: ReceiptRead | null = null;
    let aiNote = '';
    const ai = await getAiSettings();
    if (ai.on && ai.key && !aiBlocked && navigator.onLine && AI_TYPES.test(stored.type)) {
      update(item.key, { message: 'Leyendo con IA…' });
      try {
        read = { r: await readWithClaude(ai.key, stored, ctx), text: '', via: 'ia' };
      } catch (e) {
        const err = e instanceof AiError ? e : new AiError('la IA no respondió');
        // Con una clave inválida o sin saldo no se insiste en esta sesión.
        if (err.badKey) aiBlocked = err.message;
        aiNote = `IA no disponible (${err.message}); se usó la lectura local`;
      }
    }
    read ??= await readReceiptLocal(stored, ctx, (p) =>
      update(item.key, { progress: p, message: `Leyendo ${Math.round(p * 100)} %` }),
    );
    const pool = await getDB().invoices.toArray();
    const draft = draftFromRead(tour, stored, read, pool);
    const inv = await addInvoice(draft, stored);
    const dupDoc = inv.dupOf ? pool.find((x) => x.id === inv.dupOf)?.docId : '';
    update(item.key, {
      state: inv.dupOf ? 'duplicate' : 'review',
      progress: 1,
      invoiceId: inv.id,
      message: [
        inv.docId,
        read.via === 'ia' ? 'leída con IA' : '',
        aiNote,
        read.error ? `sin lectura automática (${read.error})` : '',
        inv.dupOf ? `posible duplicado de ${dupDoc} (${inv.dupWhy})` : '',
      ]
        .filter(Boolean)
        .join(' · '),
    });
  } catch (e) {
    update(item.key, { state: 'error', message: `NO se guardó: ${storageErrorText(e)}` });
  }
}

export function clearFinished(): void {
  items = items.filter((x) => x.state === 'pending' || x.state === 'processing');
  emit();
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export const useQueue = (): QueueItem[] => useSyncExternalStore(subscribe, () => items);
