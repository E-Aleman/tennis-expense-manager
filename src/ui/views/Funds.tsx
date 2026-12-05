import { useState } from 'react';
import { CURRENCIES } from '../../domain/geo.ts';
import { fmtAmount, fmtRate, parseNum } from '../../domain/money.ts';
import { fmtDate } from '../../domain/text.ts';
import type { AppliedRate, Fund, FundKind, Invoice, Tour } from '../../domain/types.ts';
import { rateOptions, usdOf, USD_RATE } from '../../liquidation/rates.ts';
import { balanceMessage, FUND_LABEL, toItf, totals } from '../../liquidation/settlement.ts';
import { storageErrorText } from '../../storage/db.ts';
import { deleteFund, newFund, saveFund } from '../../storage/liquidation-repo.ts';
import { RateInput } from '../components/RateInput.tsx';
import { useRates } from '../hooks.ts';
import { Modal } from '../Modal.tsx';
import { useToast } from '../toast.tsx';
import s from '../ui.module.css';

const HINT: Record<FundKind, string> = {
  prev: 'Saldo arrastrado de tu liquidación anterior (fila 89). Usa un monto negativo si la ITF te debía dinero.',
  itf: 'Dinero recibido de la ITF (fila 90).',
  other: 'Dinero recibido de otras fuentes, p. ej. tu federación (filas 91 a 95).',
  returned: 'Efectivo que devolviste (fila 96).',
};

function FundForm({ tour, fund, onClose }: { tour: Tour; fund: Fund | null; onClose: () => void }) {
  const toast = useToast();
  const rates = useRates() ?? [];
  const [f, setF] = useState(() => fund ?? newFund(tour.id));
  const [amt, setAmt] = useState(fund ? String(fund.amount) : '');
  const [rate, setRate] = useState<AppliedRate | null>(fund?.rate ?? null);
  const [err, setErr] = useState('');
  const amount = parseNum(amt);
  // En un anticipo, lo favorable para el entrenador es el tipo que da MENOS USD; en una devolución, MÁS.
  const opts = rateOptions(
    { currency: f.currency, date: f.date, amount: Number.isFinite(amount) ? amount : 0 },
    rates,
    f.kind === 'returned' ? 'high' : 'low',
  );

  const save = async () => {
    const r = f.currency === 'USD' ? USD_RATE : rate;
    const errs = [
      !f.date && 'Indica la fecha.',
      !(Number.isFinite(amount) && amount !== 0) && 'Indica un monto válido.',
      amount < 0 && f.kind !== 'prev' && 'Solo el saldo anterior admite montos negativos.',
      !r && `Indica un tipo de cambio válido para ${f.currency}.`,
    ].filter(Boolean);
    if (errs.length || !r) return setErr(errs.join(' '));
    try {
      await saveFund({ ...f, amount, rate: r });
      toast('Movimiento guardado');
      onClose();
    } catch (e) {
      setErr(`NO se guardó el movimiento. ${storageErrorText(e)}`);
    }
  };

  return (
    <Modal
      title={fund ? 'Editar movimiento' : 'Registrar fondos'}
      onClose={onClose}
      footer={
        <>
          {fund && (
            <button
              type="button"
              className={s.danger}
              onClick={() =>
                confirm('¿Eliminar este movimiento de fondos?') &&
                void deleteFund(fund.id).then(onClose)
              }
            >
              Eliminar
            </button>
          )}
          <span className={s.spacer} />
          <button type="button" className={s.btn} onClick={onClose}>
            Cancelar
          </button>
          <button type="button" className={s.primary} onClick={() => void save()}>
            Guardar movimiento
          </button>
        </>
      }
    >
      <div className={s.form}>
        <label className={`${s.field} ${s.full}`}>
          <span>Tipo de movimiento</span>
          <select
            className={s.input}
            value={f.kind}
            onChange={(e) => setF({ ...f, kind: e.target.value as FundKind })}
          >
            {Object.entries(FUND_LABEL).map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
          <span className={s.muted}>{HINT[f.kind]}</span>
        </label>
        <label className={s.field}>
          <span>Fecha</span>
          <input
            type="date"
            className={s.input}
            value={f.date}
            onChange={(e) => setF({ ...f, date: e.target.value })}
          />
        </label>
        <label className={s.field}>
          <span>Fuente o referencia</span>
          <input
            className={s.input}
            value={f.source}
            placeholder="Ej.: Transferencia ITF ref. 1234"
            onChange={(e) => setF({ ...f, source: e.target.value })}
          />
        </label>
        <label className={s.field}>
          <span>Moneda</span>
          <select
            className={s.input}
            value={f.currency}
            onChange={(e) => {
              setF({ ...f, currency: e.target.value });
              setRate(null);
            }}
          >
            {CURRENCIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.code} · {c.es}
              </option>
            ))}
          </select>
        </label>
        <label className={s.field}>
          <span>Monto original</span>
          <input
            className={s.input}
            inputMode="decimal"
            value={amt}
            onChange={(e) => setAmt(e.target.value)}
          />
        </label>
        {f.currency !== 'USD' && opts.length > 0 && (
          <div className={`${s.full} ${s.cands}`}>
            <span className={s.muted}>De la tabla:</span>
            {opts.map((o) => (
              <button key={o.key} type="button" className={s.chip} onClick={() => setRate(o.rate)}>
                {o.label}: 1 USD = {fmtRate(1 / o.rate.usdPerUnit)}
              </button>
            ))}
          </div>
        )}
        <div className={s.full}>
          <RateInput
            key={`${f.currency}:${rate?.usdPerUnit ?? ''}`}
            currency={f.currency}
            amount={Number.isFinite(amount) ? amount : null}
            initial={rate}
            onChange={setRate}
          />
        </div>
      </div>
      {err && <div className={s.err}>{err}</div>}
    </Modal>
  );
}

export function FundsView({
  tour,
  invoices,
  funds,
}: {
  tour: Tour;
  invoices: Invoice[];
  funds: Fund[];
}) {
  const [edit, setEdit] = useState<Fund | null | undefined>(undefined);
  const exps = invoices
    .filter((e) => e.state === 'validated')
    .map(toItf)
    .filter((x) => !!x);
  const T = totals(exps, funds);
  const msg = balanceMessage(T.final);
  const missing = invoices.filter((e) => e.state === 'validated' && !e.rate).length;
  return (
    <>
      <div className={s.head}>
        <div>
          <h1>Fondos</h1>
          <p>Saldo anterior, anticipos y devoluciones de {tour.name}</p>
        </div>
        <button type="button" className={s.primary} onClick={() => setEdit(null)}>
          ＋ Registrar fondos
        </button>
      </div>
      <div className={s.grid}>
        <div className={s.kpi}>
          <span>Saldo anterior</span>
          <b>{fmtAmount(T.prev)}</b>
        </div>
        <div className={s.kpi}>
          <span>Anticipos (ITF + otras)</span>
          <b>{fmtAmount(T.adv)}</b>
        </div>
        <div className={s.kpi}>
          <span>Gastos validados</span>
          <b>{fmtAmount(T.exp)}</b>
        </div>
        <div className={s.kpi}>
          <span>Devoluciones</span>
          <b>{fmtAmount(T.returned)}</b>
        </div>
        <div className={s.kpi}>
          <span>Saldo final (USD)</span>
          <b data-testid="final-balance">{fmtAmount(T.final)}</b>
        </div>
      </div>
      <div
        className={msg.kind === 'refund' ? s.ok : msg.kind === 'owe' ? s.warn : s.note}
        data-testid="balance-msg"
      >
        {msg.text}
      </div>
      {missing > 0 && (
        <div className={s.warn}>
          {missing} factura(s) validadas sin tipo de cambio no suman todavía.{' '}
          <a href="#/tasas">Aplicar tipos de cambio</a>
        </div>
      )}
      <section className={s.card} aria-label="Movimientos de fondos">
        {funds.length === 0 ? (
          <p className={s.muted}>Sin movimientos. Registra los anticipos que recibiste.</p>
        ) : (
          <table className={s.table}>
            <thead>
              <tr>
                <th>Fecha</th>
                <th>Tipo</th>
                <th>Fuente</th>
                <th style={{ textAlign: 'right' }}>Monto</th>
                <th style={{ textAlign: 'right' }}>USD</th>
              </tr>
            </thead>
            <tbody>
              {funds.map((f) => (
                <tr
                  key={f.id}
                  tabIndex={0}
                  onClick={() => setEdit(f)}
                  onKeyDown={(k) => k.key === 'Enter' && setEdit(f)}
                >
                  <td>{fmtDate(f.date)}</td>
                  <td>{FUND_LABEL[f.kind]}</td>
                  <td className={s.cut}>{f.source}</td>
                  <td className={s.num}>
                    {fmtAmount(f.amount)} {f.currency}
                  </td>
                  <td className={s.num}>{fmtAmount(usdOf(f.amount, f.rate))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      {edit !== undefined && (
        <FundForm tour={tour} fund={edit} onClose={() => setEdit(undefined)} />
      )}
    </>
  );
}
