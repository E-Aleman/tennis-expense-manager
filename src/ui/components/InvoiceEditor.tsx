import { useMemo, useState, type ReactNode } from 'react';
import {
  buildDetail,
  CATS,
  CONCEPT_MAX,
  isMeal,
  PAY_METHODS,
  TEAMS,
  type CatKey,
  type PayMethod,
  type TeamChoice,
} from '../../domain/categories.ts';
import { COUNTRIES, CURRENCIES } from '../../domain/geo.ts';
import { fmtAmount, fmtRate, isNum, parseNum } from '../../domain/money.ts';
import { rateOptions, USD_RATE } from '../../liquidation/rates.ts';
import { useRates, useTours } from '../hooks.ts';
import { RateInput } from './RateInput.tsx';
import {
  alertsOf,
  amountIssue,
  applyConcept,
  askOf,
  blockers,
  docName,
  outsideTour,
  statusOf,
  tourRangeText,
} from '../../domain/rules.ts';
import { fmtDate } from '../../domain/text.ts';
import type { ConfField, Invoice } from '../../domain/types.ts';
import { storageErrorText } from '../../storage/db.ts';
import {
  attachFiles,
  deleteInvoice,
  detachFile,
  markNotDuplicate,
  mergeInvoices,
  prepareFile,
  saveInvoice,
} from '../../storage/repo.ts';
import { useToast } from '../toast.tsx';
import s from '../ui.module.css';
import { FileView } from './FileView.tsx';
import { StatusBadge } from './Status.tsx';

interface Props {
  invoice: Invoice;
  all: readonly Invoice[];
  /** Se llama tras validar, eliminar o unir, para pasar a la siguiente. */
  onDone?: () => void;
}

const confClass = (c: string | undefined) =>
  c === 'low' ? s.confLow : c === 'none' ? s.confNone : '';

function Field({ label, children, full }: { label: string; children: ReactNode; full?: boolean }) {
  return (
    <label className={`${s.field} ${full ? s.full : ''}`}>
      <span>{label}</span>
      {children}
    </label>
  );
}

const numText = (v: number | null) => (v == null ? '' : String(v));

export const editorKey = (e: Invoice): string => `${e.id}:${e.updatedAt}`;

export function InvoiceEditor({ invoice, all, onDone }: Props) {
  const toast = useToast();
  const rates = useRates() ?? [];
  const tour = useTours()?.find((t) => t.id === invoice.tourId);
  const [e, setE] = useState<Invoice>(invoice);
  const [nums, setNums] = useState(() => ({
    subtotal: numText(invoice.subtotal),
    tax: numText(invoice.tax),
    discount: numText(invoice.discount),
    tip: numText(invoice.tip),
    total: numText(invoice.total),
  }));
  const [busy, setBusy] = useState(false);
  const [dirty, setDirty] = useState(false);
  // El estado se inicializa una vez: quien lo usa le pone `key={editorKey(invoice)}` para que se
  // recargue solo cuando cambia ESTA factura en la base (no por cambios en otras).

  /** Cambiar un campo lo da por confirmado por el usuario (confianza alta). */
  const set = (p: Partial<Invoice>, conf?: ConfField) => {
    setDirty(true);
    setE((x) => {
      const n = { ...x, ...p };
      if (conf) n.conf = { ...x.conf, [conf]: 'high' };
      // Un tipo de cambio de otra moneda nunca se conserva: al cambiar la moneda se vuelve a elegir.
      // Otra fecha: la confirmación de «fuera de la gira» ya no vale.
      if ('issueDate' in p && p.issueDate !== x.issueDate) n.dateConfirmed = false;
      if ('currency' in p && p.currency !== x.currency)
        n.rate = p.currency === 'USD' ? USD_RATE : null;
      if (!n.detailManual && ('merchant' in p || 'invoiceNo' in p || 'issueTime' in p))
        n.detail = buildDetail(n);
      return n;
    });
  };
  const setNum = (k: keyof typeof nums, text: string) => {
    setNums((x) => ({ ...x, [k]: text }));
    const v = parseNum(text);
    set(
      { [k]: text.trim() === '' || !isNum(v) ? null : v } as Partial<Invoice>,
      k === 'total' ? 'amount' : undefined,
    );
    if (k === 'total') set({ totalConfirmed: true });
  };
  const pickTotal = (v: number) => {
    setNums((x) => ({ ...x, total: String(v) }));
    set({ total: v, totalConfirmed: true }, 'amount');
  };
  const pickConcept = (cat: CatKey | '', team?: TeamChoice) => {
    setDirty(true);
    setE((x) => ({ ...applyConcept(x, cat, team), conf: { ...x.conf, cat: 'high' } }));
  };

  const others = useMemo(() => all.filter((x) => x.id !== e.id).concat(e), [all, e]);
  const blocks = blockers(e, others, tour);
  const alerts = alertsOf(e, new Date(), tour);
  const outside = outsideTour(e, tour);
  const issue = amountIssue(e);
  const ask = askOf(e);
  const dup = e.dupOf ? all.find((x) => x.id === e.dupOf) : undefined;
  const status = statusOf(e, others);

  const run = async (fn: () => Promise<unknown>, okMsg: string, done = false) => {
    setBusy(true);
    try {
      await fn();
      toast(okMsg);
      setDirty(false);
      if (done) onDone?.();
    } catch (err) {
      toast(`NO se guardó: ${storageErrorText(err)}`, true);
    } finally {
      setBusy(false);
    }
  };

  const save = () => run(() => saveInvoice(e), 'Cambios guardados');
  const validate = () =>
    run(
      () =>
        saveInvoice({
          ...e,
          rate: e.rate ?? (e.currency === 'USD' ? USD_RATE : null),
          state: 'validated',
          validatedAt: new Date().toISOString(),
          totalConfirmed: true,
        }),
      `${e.docId} validada`,
      true,
    );

  return (
    <div className={s.editor}>
      <div className={s.viewer}>
        <FileView
          fileIds={e.fileIds}
          onAttach={(files) =>
            void run(async () => {
              // Se guarda primero lo editado: adjuntar recarga la factura desde la base.
              if (dirty) await saveInvoice(e);
              await attachFiles(e.id, await Promise.all(files.map(prepareFile)));
            }, 'Documento adjuntado')
          }
          onRemove={(fileId) =>
            confirm('¿Quitar este documento de la factura? Se borrará el archivo original.') &&
            void run(async () => {
              if (dirty) await saveInvoice(e);
              await detachFile(e.id, fileId);
            }, 'Documento quitado')
          }
        />
      </div>
      <div>
        <div className={s.row} style={{ marginBottom: 8 }}>
          <b>{e.docId}</b>
          <StatusBadge status={status} />
          <span className={s.muted} title="Nombre estándar del documento">
            {docName(e)}
          </span>
        </div>

        {dup && (
          <div className={s.warn} data-testid="dup-box">
            <b>Posible duplicado</b> de {dup.docId} ({e.dupWhy}): {fmtDate(dup.issueDate)} ·{' '}
            {dup.merchant || dup.concept || 'sin comercio'} · {fmtAmount(dup.total)}{' '}
            {dup.currency ?? ''}
            <div className={s.row} style={{ marginTop: 8 }}>
              <button
                type="button"
                className={`${s.btn} ${s.small}`}
                disabled={busy}
                onClick={() =>
                  run(() => mergeInvoices(dup.id, e.id), `Fotos unidas en ${dup.docId}`, true)
                }
              >
                Es la misma: unir fotos
              </button>
              <button
                type="button"
                className={`${s.btn} ${s.small}`}
                disabled={busy}
                onClick={() => run(() => markNotDuplicate(e.id), 'Marcada como distinta')}
              >
                No es duplicado
              </button>
            </div>
          </div>
        )}

        <div className={s.form}>
          <Field label="Fecha de emisión">
            <input
              type="date"
              className={`${s.input} ${confClass(e.conf.date)}`}
              value={e.issueDate ?? ''}
              onChange={(x) => set({ issueDate: x.target.value || null }, 'date')}
            />
          </Field>
          <Field label="Hora de emisión">
            <input
              type="time"
              className={`${s.input} ${confClass(e.conf.time)}`}
              value={e.issueTime ?? ''}
              onChange={(x) => set({ issueTime: x.target.value || null }, 'time')}
            />
          </Field>
          <Field label="Establecimiento">
            <input
              className={`${s.input} ${confClass(e.conf.merchant)}`}
              value={e.merchant}
              onChange={(x) => set({ merchant: x.target.value }, 'merchant')}
            />
          </Field>
          <Field label="Nº de factura">
            <input
              className={`${s.input} ${confClass(e.conf.invoice)}`}
              value={e.invoiceNo}
              onChange={(x) => set({ invoiceNo: x.target.value }, 'invoice')}
            />
          </Field>
          <Field label="País">
            <select
              className={`${s.input} ${confClass(e.conf.country)}`}
              value={e.country ?? ''}
              onChange={(x) => set({ country: x.target.value || null }, 'country')}
            >
              <option value="">— Sin país —</option>
              {COUNTRIES.map((c) => (
                <option key={c.iso3} value={c.iso3}>
                  {c.es} ({c.iso3})
                </option>
              ))}
            </select>
          </Field>
          <Field label="Moneda">
            <select
              className={`${s.input} ${confClass(e.conf.currency)}`}
              value={e.currency ?? ''}
              onChange={(x) => set({ currency: x.target.value || null }, 'currency')}
            >
              <option value="">— Sin moneda —</option>
              {CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} · {c.es}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Subtotal">
            <input
              inputMode="decimal"
              className={s.input}
              value={nums.subtotal}
              onChange={(x) => setNum('subtotal', x.target.value)}
            />
          </Field>
          <Field label="Impuestos">
            <input
              inputMode="decimal"
              className={s.input}
              value={nums.tax}
              onChange={(x) => setNum('tax', x.target.value)}
            />
          </Field>
          <Field label="Descuentos">
            <input
              inputMode="decimal"
              className={s.input}
              value={nums.discount}
              onChange={(x) => setNum('discount', x.target.value)}
            />
          </Field>
          <Field label="Propina">
            <input
              inputMode="decimal"
              className={s.input}
              value={nums.tip}
              onChange={(x) => setNum('tip', x.target.value)}
            />
          </Field>
          <Field label={`Total (${e.currency ?? 'moneda original'})`} full>
            <input
              inputMode="decimal"
              data-testid="total"
              className={`${s.input} ${issue ? s.confLow : confClass(e.conf.amount)}`}
              value={nums.total}
              onChange={(x) => setNum('total', x.target.value)}
            />
          </Field>
          {(issue ||
            (e.totalCandidates.length > 1 && !e.totalConfirmed && e.conf.amount !== 'high')) && (
            <div className={`${s.full} ${s.cands}`} data-testid="cands">
              <span className={s.muted}>
                {issue === 'alto'
                  ? 'El total parece alto. '
                  : issue === 'dudoso'
                    ? 'El total es dudoso. '
                    : ''}
                Toca el total correcto:
              </span>
              {e.totalCandidates.map((v) => (
                <button
                  key={v}
                  type="button"
                  className={v === e.total ? s.chipOn : s.chip}
                  onClick={() => pickTotal(v)}
                >
                  {fmtAmount(v)}
                </button>
              ))}
              {isNum(e.total) && !e.totalCandidates.includes(e.total) && (
                <button type="button" className={s.chip} onClick={() => pickTotal(e.total ?? 0)}>
                  {fmtAmount(e.total)} es correcto
                </button>
              )}
            </div>
          )}
          {e.currency && e.currency !== 'USD' && (
            <div className={s.full} data-testid="rate-box">
              <span className={s.muted}>
                Tipo de cambio para la liquidación{' '}
                {e.rate
                  ? `(aplicado: 1 USD = ${fmtRate(1 / e.rate.usdPerUnit)} ${e.currency}${isNum(e.total) ? ` → ${fmtAmount(e.total * e.rate.usdPerUnit)} USD` : ''})`
                  : '(sin aplicar)'}
              </span>
              <div className={s.cands}>
                {rateOptions(
                  {
                    currency: e.currency,
                    date: e.issueDate,
                    amount: e.total,
                    printedRate: e.printedRate,
                    current: e.rate,
                  },
                  rates,
                ).map((o, i) => (
                  <button
                    key={o.key}
                    type="button"
                    className={
                      e.rate && Math.abs(e.rate.usdPerUnit - o.rate.usdPerUnit) < 1e-12
                        ? s.chipOn
                        : s.chip
                    }
                    onClick={() => set({ rate: o.rate })}
                  >
                    {o.label}: 1 USD = {fmtRate(1 / o.rate.usdPerUnit)}
                    {i === 0 ? ' ★' : ''}
                  </button>
                ))}
              </div>
              <details>
                <summary className={s.muted}>Escribir otro tipo</summary>
                <RateInput
                  currency={e.currency}
                  amount={e.total}
                  initial={e.rate}
                  onChange={(r) => r && set({ rate: r })}
                />
              </details>
            </div>
          )}
          <Field label="Método de pago">
            <select
              className={s.input}
              value={e.payMethod}
              onChange={(x) => set({ payMethod: x.target.value as PayMethod })}
            >
              <option value="">—</option>
              {Object.entries(PAY_METHODS).map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Nº de recibo (columna C)">
            <input
              className={s.input}
              value={e.receipt}
              onChange={(x) => set({ receipt: x.target.value })}
            />
          </Field>

          <div className={s.full}>
            <span className={s.muted}>
              {ask[0] === 'team'
                ? '¿Para quién fue la comida?'
                : ask[0] === 'meal'
                  ? '¿Qué comida fue?'
                  : 'Tipo de gasto'}
            </span>
            <div className={s.cands}>
              {CATS.filter((c) => ask[0] !== 'meal' || ('meal' in c && c.meal)).map((c) => (
                <button
                  key={c.k}
                  type="button"
                  className={e.cat === c.k ? s.chipOn : s.chip}
                  onClick={() => pickConcept(c.k)}
                >
                  {c.ic} {c.l}
                </button>
              ))}
            </div>
            {isMeal(e.cat) && (
              <div className={s.cands}>
                {TEAMS.map((t) => (
                  <button
                    key={t.k}
                    type="button"
                    className={e.team === t.k ? s.chipOn : s.chip}
                    onClick={() => pickConcept(e.cat, t.k)}
                  >
                    {t.l}
                  </button>
                ))}
                <button
                  type="button"
                  className={e.team === '-' ? s.chipOn : s.chip}
                  onClick={() => pickConcept(e.cat, '-')}
                >
                  Sin equipo
                </button>
              </div>
            )}
          </div>
          <Field label={`Concepto corto (${e.concept.length}/${CONCEPT_MAX})`}>
            <input
              maxLength={CONCEPT_MAX}
              className={`${s.input} ${e.concept ? '' : s.confNone}`}
              value={e.concept}
              onChange={(x) =>
                set({ concept: x.target.value, cat: e.concept === x.target.value ? e.cat : '' })
              }
            />
          </Field>
          <Field label="Descripción (artículos)">
            <input
              className={s.input}
              value={e.items}
              onChange={(x) => set({ items: x.target.value })}
            />
          </Field>
          <Field label="Detalle ampliado (columna Q)" full>
            <textarea
              className={s.input}
              rows={2}
              value={e.detail}
              onChange={(x) => set({ detail: x.target.value, detailManual: true })}
            />
          </Field>
        </div>

        {alerts.length > 0 && (
          <div className={s.warn} data-testid="alerts">
            <b>Revisa: </b>
            {alerts.join('; ')}.
          </div>
        )}
        {outside && (
          <label className={s.check} data-testid="date-outside">
            <input
              type="checkbox"
              checked={!!e.dateConfirmed}
              onChange={(x) => set({ dateConfirmed: x.target.checked })}
            />
            La fecha es correcta: este gasto es de la gira aunque sea del {fmtDate(e.issueDate)} (la
            gira va del {tourRangeText(tour)}).
          </label>
        )}
        {blocks.length > 0 && (
          <div className={s.note}>Para validar falta: {blocks.join(', ')}.</div>
        )}
        {e.ocrText && (
          <details className={s.muted}>
            <summary>Texto leído</summary>
            <pre style={{ whiteSpace: 'pre-wrap', maxHeight: 200, overflow: 'auto' }}>
              {e.ocrText}
            </pre>
          </details>
        )}

        <div className={s.row} style={{ marginTop: 12 }}>
          <button
            type="button"
            className={s.danger}
            disabled={busy}
            onClick={() =>
              confirm(`¿Eliminar ${e.docId} y su documento original? No se puede deshacer.`) &&
              void run(() => deleteInvoice(e.id), `${e.docId} eliminada`, true)
            }
          >
            Eliminar
          </button>
          <span className={s.spacer} />
          <button
            type="button"
            className={s.btn}
            disabled={busy || !dirty}
            onClick={() => void save()}
          >
            Guardar
          </button>
          <button
            type="button"
            className={s.accent}
            disabled={busy || blocks.length > 0}
            onClick={() => void validate()}
          >
            {e.state === 'validated' ? 'Guardar validada' : 'Validar'}
          </button>
        </div>
      </div>
    </div>
  );
}
