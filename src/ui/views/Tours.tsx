import { useState } from 'react';
import { TEAMS } from '../../domain/categories.ts';
import { COUNTRIES } from '../../domain/geo.ts';
import type { TeamDefault, Tour } from '../../domain/types.ts';
import { storageErrorText } from '../../storage/db.ts';
import { tourRangeText } from '../../domain/rules.ts';
import { activeProfile } from '../../storage/profiles.ts';
import { defaultPeriod, deleteTour, newTour, saveTour } from '../../storage/repo.ts';
import { setCurrentTour, useInvoices } from '../hooks.ts';
import { Modal } from '../Modal.tsx';
import { useToast } from '../toast.tsx';
import s from '../ui.module.css';

export function TourForm({ tour, onClose }: { tour: Tour | null; onClose: () => void }) {
  const toast = useToast();
  const isNew = !tour;
  const [t, setT] = useState<Tour>(() => {
    if (tour) return tour;
    // Las giras nuevas llevan el nombre y el país del perfil.
    const p = activeProfile();
    return newTour(p ? { coach: p.name, defaultCountry: p.country } : {});
  });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const invoices = useInvoices(tour?.id ?? null);
  const set = (p: Partial<Tour>) => setT((x) => ({ ...x, ...p }));

  /** Al poner la fecha de inicio, el período (M4) se ajusta solo si no se había cambiado a mano. */
  const setStart = (start: string) => {
    const auto = defaultPeriod(t.startDate ? new Date(`${t.startDate}T12:00:00`) : new Date());
    const p: Partial<Tour> = { startDate: start };
    if (start && (!t.period || t.period === auto))
      p.period = defaultPeriod(new Date(`${start}T12:00:00`));
    set(p);
  };

  const save = async () => {
    if (!t.name.trim() || !t.coach.trim()) {
      setErr('Indica el nombre de la gira y del entrenador.');
      return;
    }
    if (!t.startDate !== !t.endDate) {
      setErr('Indica las dos fechas de la gira (inicio y fin), o ninguna.');
      return;
    }
    if (t.startDate && t.endDate && t.endDate < t.startDate) {
      setErr('El fin de la gira no puede ser anterior al inicio.');
      return;
    }
    setBusy(true);
    try {
      await saveTour({ ...t, name: t.name.trim(), coach: t.coach.trim() }, isNew);
      toast(isNew ? 'Gira creada' : 'Gira guardada');
      onClose();
    } catch (e) {
      setErr(`NO se guardó la gira. ${storageErrorText(e)}`);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!tour) return;
    const n = invoices?.length ?? 0;
    if (
      !confirm(
        `Se eliminará «${tour.name}» con ${n} facturas y sus documentos. No se puede deshacer. ¿Continuar?`,
      )
    )
      return;
    try {
      await deleteTour(tour.id);
      toast('Gira eliminada');
      onClose();
    } catch (e) {
      toast(`No se eliminó: ${storageErrorText(e)}`, true);
    }
  };

  return (
    <Modal
      title={isNew ? 'Nueva gira' : 'Editar gira'}
      onClose={onClose}
      footer={
        <>
          {!isNew && (
            <button type="button" className={s.danger} onClick={() => void remove()}>
              Eliminar gira
            </button>
          )}
          <span className={s.spacer} />
          <button type="button" className={s.btn} onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className={s.primary} disabled={busy} onClick={() => void save()}>
            Guardar gira
          </button>
        </>
      }
    >
      <div className={s.form}>
        <label className={`${s.field} ${s.full}`}>
          <span>Nombre de la gira</span>
          <input
            className={s.input}
            value={t.name}
            onChange={(e) => set({ name: e.target.value })}
            placeholder="Ej.: Gira COSAT Sudamérica"
          />
        </label>
        <label className={`${s.field} ${s.full}`}>
          <span>Entrenador (celda C4)</span>
          <input
            className={s.input}
            value={t.coach}
            onChange={(e) => set({ coach: e.target.value })}
            autoComplete="name"
          />
        </label>
        <label className={s.field}>
          <span>Inicio de la gira</span>
          <input
            type="date"
            className={s.input}
            value={t.startDate ?? ''}
            onChange={(e) => setStart(e.target.value)}
          />
        </label>
        <label className={s.field}>
          <span>Fin de la gira</span>
          <input
            type="date"
            className={s.input}
            value={t.endDate ?? ''}
            min={t.startDate || undefined}
            onChange={(e) => set({ endDate: e.target.value })}
          />
        </label>
        <p className={`${s.muted} ${s.full}`} style={{ margin: 0 }}>
          Con las fechas, el lector resuelve si «11/10» es 11 de octubre o 10 de noviembre, y te
          avisa si una factura cae fuera de la gira.
        </p>
        <label className={s.field}>
          <span>Período (M4)</span>
          <input
            className={s.input}
            value={t.period}
            onChange={(e) => set({ period: e.target.value })}
            placeholder="NOVEMBER-26"
          />
        </label>
        <label className={s.field}>
          <span>Nº de reclamación (J4)</span>
          <input
            className={s.input}
            value={t.claimNo}
            onChange={(e) => set({ claimNo: e.target.value })}
          />
        </label>
        <label className={s.field}>
          <span>País predeterminado</span>
          <select
            className={s.input}
            value={t.defaultCountry}
            onChange={(e) => set({ defaultCountry: e.target.value })}
          >
            <option value="">— Ninguno —</option>
            {COUNTRIES.map((c) => (
              <option key={c.iso3} value={c.iso3}>
                {c.es}
              </option>
            ))}
          </select>
        </label>
        <label className={s.field}>
          <span>Equipo (para las comidas)</span>
          <select
            className={s.input}
            value={t.team}
            onChange={(e) => set({ team: e.target.value as TeamDefault })}
          >
            <option value="">Varios: preguntar en cada comida</option>
            {TEAMS.map((x) => (
              <option key={x.k} value={x.k}>
                {x.l}
              </option>
            ))}
          </select>
        </label>
      </div>
      {err && <div className={s.err}>{err}</div>}
    </Modal>
  );
}

export function ToursView({ tours, currentId }: { tours: Tour[]; currentId: string | null }) {
  const [edit, setEdit] = useState<Tour | null | undefined>(undefined);
  const all = useInvoices();
  return (
    <>
      <div className={s.head}>
        <div>
          <h1>Giras</h1>
          <p>Cada gira agrupa sus facturas, fondos y su liquidación.</p>
        </div>
        <button type="button" className={s.primary} onClick={() => setEdit(null)}>
          ＋ Nueva gira
        </button>
      </div>
      {tours.length === 0 && (
        <div className={`${s.card} ${s.empty}`}>
          Aún no tienes giras. Crea la primera para empezar.
        </div>
      )}
      <div className={s.grid}>
        {tours.map((t) => (
          <div key={t.id} className={s.card} style={{ margin: 0 }}>
            <div className={s.row}>
              <b style={{ fontSize: 17 }}>{t.name}</b>
              {t.id === currentId && (
                <span className={`${s.badge} ${s['s-validated']}`}>Activa</span>
              )}
            </div>
            <p className={s.muted}>
              {t.coach} · {tourRangeText(t) || t.period || 'sin período'} ·{' '}
              {all?.filter((e) => e.tourId === t.id).length ?? 0} facturas
            </p>
            <div className={s.row}>
              {t.id !== currentId && (
                <button
                  type="button"
                  className={`${s.btn} ${s.small}`}
                  onClick={() => void setCurrentTour(t.id)}
                >
                  Usar esta gira
                </button>
              )}
              <button type="button" className={`${s.btn} ${s.small}`} onClick={() => setEdit(t)}>
                Editar
              </button>
            </div>
          </div>
        ))}
      </div>
      {edit !== undefined && <TourForm tour={edit} onClose={() => setEdit(undefined)} />}
    </>
  );
}
