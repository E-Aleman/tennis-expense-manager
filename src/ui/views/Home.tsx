import { fmtAmount } from '../../domain/money.ts';
import { statusOf } from '../../domain/rules.ts';
import type { Invoice, Tour } from '../../domain/types.ts';
import { totalsByCurrency } from '../../excel/base-export.ts';
import s from '../ui.module.css';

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
          Los montos se muestran en su moneda original. La conversión a USD se hace en la
          liquidación (fase 2).
        </p>
      </section>
    </>
  );
}
