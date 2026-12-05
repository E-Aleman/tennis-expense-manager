import { useState } from 'react';
import { CURRENCIES, currencyOfCountry } from '../../domain/geo.ts';
import { fmtAmount, fmtRate, parseNum } from '../../domain/money.ts';
import { fmtDate, todayISO } from '../../domain/text.ts';
import type { AppliedRate, Invoice, RateEntry, Tour } from '../../domain/types.ts';
import { exchangeLoss, rateOptions, suggestRate, USD_RATE } from '../../liquidation/rates.ts';
import { storageErrorText } from '../../storage/db.ts';
import { nowISO, uid } from '../../storage/ids.ts';
import { applyRates, deleteRate, newRate, saveRate } from '../../storage/liquidation-repo.ts';
import { addInvoice } from '../../storage/repo.ts';
import { RateInput } from '../components/RateInput.tsx';
import { useRates } from '../hooks.ts';
import { Modal } from '../Modal.tsx';
import { useToast } from '../toast.tsx';
import s from '../ui.module.css';

function RateForm({ rate, onClose }: { rate: RateEntry | null; onClose: () => void }) {
  const toast = useToast();
  const [r, setR] = useState<RateEntry>(
    () => rate ?? newRate({ currency: 'CRC', date: todayISO() }),
  );
  const [applied, setApplied] = useState<AppliedRate | null>(
    rate ? { usdPerUnit: rate.usdPerUnit, mode: rate.mode, input: rate.input } : null,
  );
  const [test, setTest] = useState('');
  const [err, setErr] = useState('');
  const save = async () => {
    if (r.currency === 'USD') return setErr('USD es la moneda base y siempre usa tipo 1.');
    if (!applied || !r.date) return setErr('Indica la fecha y un tipo de cambio mayor que 0.');
    try {
      await saveRate({ ...r, ...applied });
      toast('Tipo de cambio guardado');
      onClose();
    } catch (e) {
      setErr(`NO se guardó. ${storageErrorText(e)}`);
    }
  };
  const t = parseNum(test);
  return (
    <Modal
      title={rate ? 'Editar tipo de cambio' : 'Nuevo tipo de cambio'}
      onClose={onClose}
      footer={
        <>
          {rate && (
            <button
              type="button"
              className={s.danger}
              onClick={() => void deleteRate(rate.id).then(onClose)}
            >
              Eliminar
            </button>
          )}
          <span className={s.spacer} />
          <button type="button" className={s.btn} onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className={s.primary} onClick={() => void save()}>
            Guardar tipo de cambio
          </button>
        </>
      }
    >
      <div className={s.form}>
        <label className={s.field}>
          <span>Moneda</span>
          <select
            className={s.input}
            value={r.currency}
            onChange={(e) => setR({ ...r, currency: e.target.value })}
          >
            {CURRENCIES.filter((c) => c.code !== 'USD').map((c) => (
              <option key={c.code} value={c.code}>
                {c.code} · {c.es}
              </option>
            ))}
          </select>
        </label>
        <label className={s.field}>
          <span>Fecha</span>
          <input
            type="date"
            className={s.input}
            value={r.date}
            onChange={(e) => setR({ ...r, date: e.target.value })}
          />
        </label>
        <div className={s.full}>
          <RateInput
            key={r.currency}
            currency={r.currency}
            amount={Number.isFinite(t) ? t : null}
            initial={applied}
            onChange={setApplied}
          />
        </div>
        <label className={s.field}>
          <span>Monto de prueba (vista previa)</span>
          <input
            className={s.input}
            inputMode="decimal"
            value={test}
            onChange={(e) => setTest(e.target.value)}
          />
        </label>
        <label className={s.field}>
          <span>Nota (banco, casa de cambio…)</span>
          <input
            className={s.input}
            value={r.note}
            onChange={(e) => setR({ ...r, note: e.target.value })}
          />
        </label>
      </div>
      <div className={s.note}>
        Cambiar o borrar este tipo no modifica los gastos ni fondos ya guardados: cada movimiento
        conserva el tipo que se le aplicó.
      </div>
      {err && <div className={s.err}>{err}</div>}
    </Modal>
  );
}

function ExchangeDiff({ tour, onClose }: { tour: Tour; onClose: () => void }) {
  const toast = useToast();
  const rates = useRates() ?? [];
  const def = currencyOfCountry(tour.defaultCountry);
  const [cur, setCur] = useState(def && def !== 'USD' ? def : 'CRC');
  const [date, setDate] = useState(todayISO());
  const [usd, setUsd] = useState('');
  const [local, setLocal] = useState('');
  const sug = suggestRate(cur, date, rates);
  const [ref, setRef] = useState(sug ? fmtRate(1 / sug.usdPerUnit).replace(/,/g, '') : '');
  const x = exchangeLoss(parseNum(usd), parseNum(local), parseNum(ref));
  const create = async () => {
    if (!x || x.loss <= 0.004) return toast('No hay pérdida que registrar.', true);
    const t = nowISO();
    try {
      const inv = await addInvoice(
        {
          id: uid(), tourId: tour.id, state: 'review', issueDate: date, issueTime: null, merchant: 'Casa de cambio', invoiceNo: '',
          country: tour.defaultCountry || null, currency: 'USD', subtotal: null, tax: null, discount: null, tip: null, total: x.loss,
          totalCandidates: [], totalConfirmed: true, printedRate: 0, payMethod: '', cat: 'otro', team: '', catHint: '', concept: 'Exchange diff.',
          detail: `Diferencia cambiaria: cambié ${fmtAmount(parseNum(usd))} USD y recibí ${fmtAmount(parseNum(local))} ${cur} (1 USD = ${fmtRate(x.bank)}). Referencia 1 USD = ${fmtRate(parseNum(ref))} ${cur}. Pérdida ${fmtAmount(x.loss)} USD.`,
          detailManual: true, items: '', conf: {}, readVia: 'manual', ocrText: '', fileIds: [], fileHash: '', dupOf: null, dupWhy: '', notDup: [],
          rate: USD_RATE, uploadedAt: t, createdAt: t, updatedAt: t, validatedAt: null,
        },
        null,
      ); // prettier-ignore
      toast(`${inv.docId} creada en la bandeja: adjunta el comprobante del cambio y valídala.`);
      onClose();
    } catch (e) {
      toast(`NO se guardó: ${storageErrorText(e)}`, true);
    }
  };
  return (
    <Modal
      title="Diferencia cambiaria"
      onClose={onClose}
      footer={
        <>
          <button type="button" className={s.btn} onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className={s.primary} onClick={() => void create()}>
            Crear el gasto
          </button>
        </>
      }
    >
      <p className={s.muted}>
        Según las instrucciones de la ITF, si al cambiar dinero recibes un tipo peor y pierdes una
        cantidad importante, se registra la diferencia como gasto («exchange difference») con el
        comprobante del cambio.
      </p>
      <div className={s.form}>
        <label className={s.field}>
          <span>Fecha del cambio</span>
          <input
            type="date"
            className={s.input}
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </label>
        <label className={s.field}>
          <span>Moneda recibida</span>
          <select className={s.input} value={cur} onChange={(e) => setCur(e.target.value)}>
            {CURRENCIES.filter((c) => c.code !== 'USD').map((c) => (
              <option key={c.code} value={c.code}>
                {c.code} · {c.es}
              </option>
            ))}
          </select>
        </label>
        <label className={s.field}>
          <span>USD entregados</span>
          <input
            className={s.input}
            inputMode="decimal"
            value={usd}
            onChange={(e) => setUsd(e.target.value)}
          />
        </label>
        <label className={s.field}>
          <span>Monto recibido en {cur}</span>
          <input
            className={s.input}
            inputMode="decimal"
            value={local}
            onChange={(e) => setLocal(e.target.value)}
          />
        </label>
        <label className={`${s.field} ${s.full}`}>
          <span>Tipo de referencia ({cur} por 1 USD, p. ej. el de la ITF o de tu tabla)</span>
          <input
            className={s.input}
            inputMode="decimal"
            value={ref}
            onChange={(e) => setRef(e.target.value)}
          />
        </label>
      </div>
      {x ? (
        <div className={x.loss > 0.004 ? s.ok : s.warn} data-testid="xdiff">
          Te dieron 1 USD = {fmtRate(x.bank)} {cur}. Con la referencia habrías recibido{' '}
          {fmtAmount(x.atRef)} {cur}.{' '}
          {x.loss > 0.004 ? (
            <b>Pérdida a registrar: {fmtAmount(x.loss)} USD.</b>
          ) : (
            'No hay pérdida frente a la referencia.'
          )}
        </div>
      ) : (
        <div className={s.note}>
          Completa los USD entregados, el monto recibido y el tipo de referencia.
        </div>
      )}
    </Modal>
  );
}

/** Tipos de cambio: tabla por moneda y fecha, y aplicación a las facturas (la opción más favorable primero). */
export function RatesView({ tour, invoices }: { tour: Tour; invoices: Invoice[] }) {
  const toast = useToast();
  const rates = useRates() ?? [];
  const [edit, setEdit] = useState<RateEntry | null | undefined>(undefined);
  const [diff, setDiff] = useState(false);
  const pending = invoices
    .filter((e) => !e.rate && e.currency)
    .sort((a, b) => (a.issueDate ?? '').localeCompare(b.issueDate ?? ''));
  const best = (e: Invoice) =>
    rateOptions(
      { currency: e.currency, date: e.issueDate, amount: e.total, printedRate: e.printedRate },
      rates,
    )[0];
  const applyAll = async () => {
    const items = pending.flatMap((e) => {
      const opt = best(e);
      return opt ? [{ id: e.id, rate: opt.rate }] : [];
    });
    if (!items.length)
      return toast('No hay tipos en la tabla para estas monedas. Agrega uno primero.', true);
    try {
      await applyRates(items);
      toast(`Tipo aplicado a ${items.length} factura(s)`);
    } catch (e) {
      toast(`NO se guardó: ${storageErrorText(e)}`, true);
    }
  };
  const byCurrency = [...new Set(rates.map((r) => r.currency))];
  return (
    <>
      <div className={s.head}>
        <div>
          <h1>Tipos de cambio</h1>
          <p>
            La conversión a USD solo se usa en la liquidación. El tipo aplicado queda fijo en cada
            movimiento.
          </p>
        </div>
        <div className={s.row}>
          <button type="button" className={s.btn} onClick={() => setDiff(true)}>
            Diferencia cambiaria
          </button>
          <button type="button" className={s.primary} onClick={() => setEdit(null)}>
            ＋ Nuevo tipo
          </button>
        </div>
      </div>

      <section className={s.card} aria-label="Facturas sin tipo de cambio">
        <div className={s.row}>
          <h2 style={{ margin: 0 }}>Facturas sin tipo de cambio ({pending.length})</h2>
          <span className={s.spacer} />
          {pending.length > 0 && (
            <button type="button" className={s.accent} onClick={() => void applyAll()}>
              Aplicar la opción más favorable a todas
            </button>
          )}
        </div>
        {pending.length === 0 ? (
          <p className={s.muted}>Todas las facturas de la gira tienen tipo de cambio.</p>
        ) : (
          <ul className={s.list}>
            {pending.map((e) => {
              const opts = rateOptions(
                {
                  currency: e.currency,
                  date: e.issueDate,
                  amount: e.total,
                  printedRate: e.printedRate,
                },
                rates,
              );
              return (
                <li key={e.id} className={s.qrow} data-testid="rate-pending">
                  <span className={s.qname}>
                    {e.docId} · {e.merchant || e.concept || 'sin comercio'} · {fmtDate(e.issueDate)}
                  </span>
                  <b className={s.amount}>
                    {fmtAmount(e.total)} {e.currency}
                  </b>
                  <span className={s.qmsg}>
                    {opts.length === 0 ? (
                      `No hay tipo en la tabla para ${e.currency}.`
                    ) : (
                      <span className={s.cands}>
                        {opts.map((o, i) => (
                          <button
                            key={o.key}
                            type="button"
                            className={i === 0 ? s.chipOn : s.chip}
                            onClick={() =>
                              void applyRates([{ id: e.id, rate: o.rate }]).then(() =>
                                toast(`Tipo aplicado a ${e.docId}`),
                              )
                            }
                          >
                            {o.label}: 1 USD = {fmtRate(1 / o.rate.usdPerUnit)} → {fmtAmount(o.usd)}{' '}
                            USD{i === 0 ? ' ★' : ''}
                          </button>
                        ))}
                      </span>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className={s.card} aria-label="Tabla de tipos de cambio">
        <h2>Tabla de tipos de cambio</h2>
        {rates.length === 0 ? (
          <p className={s.muted}>
            Agrega el tipo de tu banco, tarjeta o casa de cambio para cada moneda y fecha.
          </p>
        ) : (
          byCurrency.map((c) => (
            <div key={c} style={{ marginBottom: 10 }}>
              <b>{c}</b>
              <table className={s.table}>
                <thead>
                  <tr>
                    <th>Fecha</th>
                    <th>1 USD =</th>
                    <th>1 {c} =</th>
                    <th>Nota</th>
                  </tr>
                </thead>
                <tbody>
                  {rates
                    .filter((r) => r.currency === c)
                    .map((r) => (
                      <tr
                        key={r.id}
                        tabIndex={0}
                        onClick={() => setEdit(r)}
                        onKeyDown={(k) => k.key === 'Enter' && setEdit(r)}
                      >
                        <td>{fmtDate(r.date)}</td>
                        <td className={s.num}>
                          {fmtRate(1 / r.usdPerUnit)} {c}
                        </td>
                        <td className={s.num}>{fmtRate(r.usdPerUnit)} USD</td>
                        <td className={s.cut}>{r.note}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          ))
        )}
      </section>
      {edit !== undefined && <RateForm rate={edit} onClose={() => setEdit(undefined)} />}
      {diff && <ExchangeDiff tour={tour} onClose={() => setDiff(false)} />}
    </>
  );
}
