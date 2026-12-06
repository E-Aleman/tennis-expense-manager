import { useMemo, useState } from 'react';
import { fmtAmount } from '../../domain/money.ts';
import { blockers, statusOf } from '../../domain/rules.ts';
import { fmtDate } from '../../domain/text.ts';
import type { Invoice, Tour } from '../../domain/types.ts';
import { createManualInvoice } from '../../services/manual.ts';
import { USD_RATE } from '../../liquidation/rates.ts';
import { storageErrorText } from '../../storage/db.ts';
import { saveInvoices } from '../../storage/repo.ts';
import { editorKey, InvoiceEditor } from '../components/InvoiceEditor.tsx';
import { StatusBadge } from '../components/Status.tsx';
import { useToast } from '../toast.tsx';
import s from '../ui.module.css';

/** Bandeja de revisión: facturas por revisar o con posible duplicado. */
export function InboxView({
  tour,
  invoices,
  all,
}: {
  tour: Tour;
  invoices: Invoice[];
  all: Invoice[];
}) {
  const toast = useToast();
  const pending = useMemo(
    () =>
      invoices
        .filter((e) => statusOf(e, all) !== 'validated')
        .sort((a, b) => a.docId.localeCompare(b.docId)),
    [invoices, all],
  );
  const [sel, setSel] = useState<string | null>(null);
  const current = pending.find((e) => e.id === sel) ?? pending[0];
  const ready = pending.filter((e) => blockers(e, all, tour).length === 0);

  const newManual = async () => {
    try {
      const inv = await createManualInvoice(tour);
      setSel(inv.id);
      toast(`${inv.docId} creada: completa los datos y adjunta el comprobante`);
    } catch (e) {
      toast(`NO se guardó: ${storageErrorText(e)}`, true);
    }
  };

  const validateReady = async () => {
    if (!ready.length) return;
    try {
      const t = new Date().toISOString();
      await saveInvoices(
        ready.map((e) => ({
          ...e,
          rate: e.rate ?? (e.currency === 'USD' ? USD_RATE : null),
          state: 'validated',
          validatedAt: t,
          totalConfirmed: true,
        })),
      );
      toast(`${ready.length} factura(s) validadas`);
    } catch (e) {
      toast(`NO se guardó: ${storageErrorText(e)}`, true);
    }
  };

  return (
    <>
      <div className={s.head}>
        <div>
          <h1>Bandeja de revisión</h1>
          <p>
            {pending.length
              ? `${pending.length} por revisar · ${ready.length} listas para validar`
              : 'Todo revisado.'}
          </p>
        </div>
        <div className={s.row}>
          <button type="button" className={s.btn} onClick={() => void newManual()}>
            ＋ Nuevo gasto manual
          </button>
          <button
            type="button"
            className={s.accent}
            disabled={!ready.length}
            onClick={() => void validateReady()}
          >
            Validar las que están listas ({ready.length})
          </button>
        </div>
      </div>
      {!current ? (
        <div className={`${s.card} ${s.empty}`}>
          No hay facturas pendientes. <a href="#/cargar">Cargar facturas</a>
        </div>
      ) : (
        <div className={s.inbox}>
          <nav className={s.card} aria-label="Facturas por revisar" style={{ padding: 8 }}>
            <ul className={s.list}>
              {pending.map((e) => {
                const b = blockers(e, all, tour);
                return (
                  <li key={e.id}>
                    <button
                      type="button"
                      className={e.id === current.id ? s.itemOn : s.item}
                      aria-current={e.id === current.id ? 'true' : undefined}
                      onClick={() => setSel(e.id)}
                    >
                      <span className={s.grow}>
                        <b>{e.merchant || e.concept || e.docId}</b>
                        <span className={s.muted}>
                          {e.docId} · {fmtDate(e.issueDate)} ·{' '}
                          {b.length ? `falta: ${b[0]}` : 'lista'}
                        </span>
                      </span>
                      <span className={s.amount}>
                        {fmtAmount(e.total)}
                        <br />
                        <StatusBadge status={statusOf(e, all)} />
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </nav>
          <section className={s.card} aria-label={`Revisión de ${current.docId}`}>
            <InvoiceEditor
              key={editorKey(current)}
              invoice={current}
              all={all}
              onDone={() => setSel(null)}
            />
          </section>
        </div>
      )}
    </>
  );
}
