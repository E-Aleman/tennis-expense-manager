import { useMemo, useState } from 'react';
import { fmtAmount } from '../../domain/money.ts';
import { outsideTour, tourRangeText } from '../../domain/rules.ts';
import { fmtDate } from '../../domain/text.ts';
import type { Fund, Invoice, Tour } from '../../domain/types.ts';
import { buildItfOutput } from '../../excel/itf-package.ts';
import { readCoaches } from '../../excel/itf.ts';
import { balanceMessage, canExport, exportPlan, MAX_ROWS } from '../../liquidation/settlement.ts';
import { loadTemplate } from '../../storage/liquidation-repo.ts';
import { extOf, getFile } from '../../storage/repo.ts';
import { download, useFileMetas } from '../hooks.ts';
import s from '../ui.module.css';

export function ExportView({
  tour,
  invoices,
  funds,
}: {
  tour: Tour;
  invoices: Invoice[];
  funds: Fund[];
}) {
  const files = useFileMetas();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [multi, setMulti] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const P = useMemo(
    () => exportPlan(invoices, funds, { from, to, multi }),
    [invoices, funds, from, to, multi],
  );
  const ok = canExport(P);
  const outside = invoices.filter(
    (e) =>
      e.tourId === tour.id &&
      e.state === 'validated' &&
      (!from || (e.issueDate ?? '') >= from) &&
      (!to || (e.issueDate ?? '') <= to) &&
      outsideTour(e, tour),
  );
  const T = P.totals;
  const msg = balanceMessage(T.final);
  const last = P.forms.at(-1);
  const notes = P.forms.flatMap((f) =>
    f.plan.notes.map((n) => (P.forms.length > 1 ? `Formulario ${f.idx}: ${n}` : n)),
  );

  const run = async (zip: boolean) => {
    setBusy(true);
    setStatus({ ok: true, text: 'Generando…' });
    try {
      const tpl = await loadTemplate();
      const out = await buildItfOutput(tpl.bytes, tour, P, {
        zip,
        coaches: tpl.own ? readCoaches(tpl.bytes) : [],
        getFile,
        typeOf: (id) => files?.[id]?.type,
        extOf,
      });
      download(out.bytes, out.name, out.mime);
      setStatus({
        ok: true,
        text: `Descarga generada: ${out.name}. Saldo C/F en el Excel: ${fmtAmount(out.balance)} USD.`,
      });
    } catch (e) {
      setStatus({
        ok: false,
        text: `No se pudo exportar: ${e instanceof Error ? e.message : String(e)}`,
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <div className={s.head}>
        <div>
          <h1>Exportar liquidación</h1>
          <p>Formulario oficial de la ITF (Expense Form) con los datos de {tour.name}</p>
        </div>
      </div>
      <section className={s.card}>
        <div className={s.form}>
          <label className={s.field}>
            <span>Desde</span>
            <input
              type="date"
              className={s.input}
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
          </label>
          <label className={s.field}>
            <span>Hasta</span>
            <input
              type="date"
              className={s.input}
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </label>
          <label className={`${s.full} ${s.row}`} style={{ gap: 8 }}>
            <input type="checkbox" checked={multi} onChange={(e) => setMulti(e.target.checked)} />
            <span>
              Si hay más de {MAX_ROWS} gastos, generar varios formularios ({MAX_ROWS} gastos cada
              uno; los fondos solo en el primero y el saldo pasa como Balance B/F).
            </span>
          </label>
        </div>
        <p className={s.muted}>
          Los fondos se filtran con el mismo rango de fechas para no repetir anticipos entre
          exportaciones.
        </p>

        <table className={s.table} style={{ marginTop: 8 }}>
          <tbody>
            <tr>
              <td>Gastos incluidos</td>
              <td className={s.num} data-testid="x-count">
                {P.exps.length}
              </td>
            </tr>
            <tr>
              <td>Saldo anterior</td>
              <td className={s.num}>{fmtAmount(T.prev)} USD</td>
            </tr>
            <tr>
              <td>Anticipos (ITF + otras fuentes)</td>
              <td className={s.num}>{fmtAmount(T.adv)} USD</td>
            </tr>
            <tr>
              <td>Gastos</td>
              <td className={s.num}>{fmtAmount(T.exp)} USD</td>
            </tr>
            <tr>
              <td>Devoluciones</td>
              <td className={s.num}>{fmtAmount(T.returned)} USD</td>
            </tr>
            <tr>
              <td>
                <b>Saldo final del sistema</b>
              </td>
              <td className={s.num} data-testid="x-final">
                <b>{fmtAmount(T.final)} USD</b>
              </td>
            </tr>
          </tbody>
        </table>
        <div className={msg.kind === 'refund' ? s.ok : msg.kind === 'owe' ? s.warn : s.note}>
          {msg.text}
        </div>

        {P.unvalidated.length > 0 && (
          <div className={s.err} data-testid="x-unvalidated">
            <b>Exportación detenida:</b> {P.unvalidated.length} factura(s) sin validar (
            {P.unvalidated.map((e) => e.docId).join(', ')}).{' '}
            <a className={`${s.btn} ${s.small}`} href="#/bandeja">
              Revisarlas
            </a>
            . No se omitirá ningún gasto.
          </div>
        )}
        {P.incomplete.length > 0 && (
          <div className={s.err} data-testid="x-incomplete">
            <b>Exportación detenida:</b>{' '}
            {P.incomplete
              .map((x) => `${x.invoice.docId} (falta ${x.missing.join(', ')})`)
              .join('; ')}
            .{' '}
            {P.incomplete.some((x) => x.missing.includes('tipo de cambio')) && (
              <a className={`${s.btn} ${s.small}`} href="#/tasas">
                Aplicar tipos de cambio
              </a>
            )}
          </div>
        )}
        {P.over && (
          <div className={s.err} data-testid="x-over">
            <b>Exportación detenida:</b> hay {P.exps.length} gastos y el formulario admite{' '}
            {MAX_ROWS}. Elige un rango de fechas más corto o marca «generar varios formularios». No
            se omitirá ningún gasto.
          </div>
        )}
        {!P.exps.length && !P.funds.length && (
          <div className={s.warn}>No hay datos en el rango elegido.</div>
        )}
        {ok && last && (
          <>
            {P.forms.length > 1 && (
              <div className={s.note} data-testid="x-forms">
                Se generarán {P.forms.length} formularios:{' '}
                {P.forms
                  .map(
                    (f) =>
                      `F${f.idx}: ${f.exps.length} gastos (${fmtDate(f.exps[0]?.date)}–${fmtDate(f.exps.at(-1)?.date)}), saldo C/F ${fmtAmount(f.balance)} USD`,
                  )
                  .join(' · ')}
              </div>
            )}
            <div
              className={Math.abs(last.balance - T.final) < 0.005 ? s.ok : s.err}
              data-testid="x-match"
            >
              {Math.abs(last.balance - T.final) < 0.005 ? '✓' : '✗'} Saldo C/F que mostrará el Excel
              {P.forms.length > 1 ? ' (último formulario)' : ''}: {fmtAmount(last.balance)} USD ·
              Sistema: {fmtAmount(T.final)} USD
            </div>
            {notes.length > 0 && (
              <div className={s.warn}>
                <b>Consolidación de fondos:</b>
                <ul style={{ margin: '4px 0 0 18px', padding: 0 }}>
                  {notes.map((n) => (
                    <li key={n}>{n}</li>
                  ))}
                </ul>
                El paquete incluye Detalle_fondos.csv con la lista completa.
              </div>
            )}
          </>
        )}
        {P.missingFiles.length > 0 && (
          <div className={s.warn}>
            {P.missingFiles.length} gasto(s) sin comprobante adjunto (
            {P.missingFiles.map((e) => e.receipt).join(', ')}): van en el Excel, pero no habrá
            archivo en el paquete.
          </div>
        )}
        {outside.length > 0 && (
          <div className={s.warn} data-testid="x-outside">
            {outside.length} gasto(s) con fecha fuera de la gira ({tourRangeText(tour)}),
            confirmados por ti:{' '}
            {outside.map((e) => `${e.docId} (${fmtDate(e.issueDate)})`).join(', ')}.
          </div>
        )}
        {P.duplicateReceipts.length > 0 && (
          <div className={s.warn}>
            Números de recibo repetidos: {P.duplicateReceipts.join(', ')}. En el paquete el segundo
            archivo llevará el sufijo _2.
          </div>
        )}

        <div className={s.row} style={{ marginTop: 12 }}>
          <button
            type="button"
            className={s.primary}
            disabled={!ok || busy}
            onClick={() => void run(false)}
          >
            ⇩ Descargar Excel
          </button>
          <button
            type="button"
            className={s.accent}
            disabled={!ok || busy}
            onClick={() => void run(true)}
          >
            ⇩ Paquete de liquidación (ZIP)
          </button>
        </div>
        <p className={s.muted} data-testid="x-folders">
          En el paquete, los comprobantes van en Comprobantes/ con una carpeta por día; cada archivo
          lleva la fecha y el número de recibo (p. ej. 2026-11-14/2026-11-14_7.jpg).
        </p>
        {status && (
          <div className={status.ok ? s.ok : s.err} role="status" data-testid="x-status">
            {status.text}
          </div>
        )}
      </section>
    </>
  );
}
