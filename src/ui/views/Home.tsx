import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';
import { fmtAmount } from '../../domain/money.ts';
import { statusOf } from '../../domain/rules.ts';
import type { Invoice, Tour } from '../../domain/types.ts';
import { totalsByCurrency } from '../../excel/base-export.ts';
import { getSetting, storageInfo } from '../../storage/repo.ts';
import s from '../ui.module.css';

const DAY = 864e5;

/** Recordatorios: respaldo pendiente y poco espacio en el dispositivo. */
function Reminders({ count }: { count: number }) {
  const last = useLiveQuery(() => getSetting<string>('lastBackup'), [], 'cargando');
  const [usage, setUsage] = useState(0);
  useEffect(() => {
    void storageInfo().then((i) => setUsage(i && i.quota ? i.usage / i.quota : 0));
  }, []);
  // Se calcula una vez al montar (no en cada render) para que el componente sea puro.
  const [now] = useState(() => Date.now());
  const stale =
    last !== 'cargando' && count > 0 && (!last || now - new Date(last).getTime() > 7 * DAY);
  return (
    <>
      {usage > 0.8 && (
        <div className={s.err} role="alert">
          Queda poco espacio en este dispositivo ({Math.round(usage * 100)} % usado). Descarga un{' '}
          <a href="#/respaldo">respaldo</a> y elimina giras antiguas.
        </div>
      )}
      {stale && (
        <div className={s.warn} data-testid="backup-reminder">
          {last
            ? 'Hace más de una semana que no respaldas tus datos.'
            : 'Todavía no has hecho ningún respaldo.'}{' '}
          Tus facturas solo están en este dispositivo: <a href="#/respaldo">descarga un respaldo</a>
          .
        </div>
      )}
    </>
  );
}

export function HomeView({
  tour,
  invoices,
  all,
}: {
  tour: Tour;
  invoices: Invoice[];
  all: Invoice[];
}) {
  const st = invoices.map((e) => statusOf(e, all));
  const review = st.filter((x) => x !== 'validated').length;
  const validated = invoices.filter((_e, i) => st[i] === 'validated');
  const totals = totalsByCurrency(validated);
  return (
    <>
      <Reminders count={all.length} />
      <div className={s.head}>
        <div>
          <h1>{tour.name}</h1>
          <p>
            {tour.coach} · {tour.period || 'sin período'}
          </p>
        </div>
        <div className={s.row}>
          <a className={s.accent} href="#/cargar">
            📷 Cargar facturas
          </a>
          {review > 0 && (
            <a className={s.btn} href="#/bandeja">
              Revisar {review}
            </a>
          )}
        </div>
      </div>
      <div className={s.grid}>
        <div className={s.kpi}>
          <span>Facturas</span>
          <b>{invoices.length}</b>
        </div>
        <div className={s.kpi}>
          <span>Validadas</span>
          <b>{validated.length}</b>
        </div>
        <div className={s.kpi}>
          <span>Por revisar</span>
          <b>{review}</b>
        </div>
      </div>
      <section className={s.card} style={{ marginTop: 14 }}>
        <h2>Gastos validados por moneda</h2>
        {totals.length === 0 ? (
          <p className={s.muted}>Aún no hay facturas validadas.</p>
        ) : (
          <div className={s.grid}>
            {totals.map((t) => (
              <div key={t.currency} className={s.kpi}>
                <span>
                  {t.currency} · {t.count}
                </span>
                <b>{fmtAmount(t.total)}</b>
              </div>
            ))}
          </div>
        )}
        <p className={s.muted}>
          Los montos se muestran en su moneda original. La conversión a USD y el saldo con la ITF
          están en <a href="#/fondos">Fondos</a> y <a href="#/exportar">Exportar</a>.
        </p>
      </section>
    </>
  );
}
