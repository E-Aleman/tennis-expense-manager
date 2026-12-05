import { useMemo, useState } from 'react';
import { GROUPS, groupLabel, groupOf } from '../../domain/categories.ts';
import { countryName, flagOf } from '../../domain/geo.ts';
import { fmtAmount } from '../../domain/money.ts';
import { STATUS_LABEL, statusOf, type VisibleStatus } from '../../domain/rules.ts';
import { fmtDate, norm, todayISO } from '../../domain/text.ts';
import type { Invoice, Tour } from '../../domain/types.ts';
import { baseWorkbook, baseZip, totalsByCurrency } from '../../excel/base-export.ts';
import { XLSX_MIME } from '../../excel/xlsx.ts';
import { extOf, getFile } from '../../storage/repo.ts';
import { editorKey, InvoiceEditor } from '../components/InvoiceEditor.tsx';
import { StatusBadge } from '../components/Status.tsx';
import { download, useFileMetas, useMedia } from '../hooks.ts';
import { Modal } from '../Modal.tsx';
import { useToast } from '../toast.tsx';
import s from '../ui.module.css';

type SortKey =
  'docId' | 'issueDate' | 'merchant' | 'country' | 'group' | 'currency' | 'total' | 'status';
type GroupBy = '' | 'fecha' | 'pais' | 'categoria' | 'moneda' | 'gira';

interface Filters {
  q: string;
  tour: string;
  country: string;
  currency: string;
  group: string;
  year: string;
  month: string;
  status: '' | VisibleStatus;
  from: string;
  to: string;
}
const EMPTY: Filters = {
  q: '',
  tour: '',
  country: '',
  currency: '',
  group: '',
  year: '',
  month: '',
  status: '',
  from: '',
  to: '',
};

const MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
];

export function BaseView({
  all,
  tours,
  currentTourId,
}: {
  all: Invoice[];
  tours: Tour[];
  currentTourId: string | null;
}) {
  const toast = useToast();
  const files = useFileMetas();
  const mobile = useMedia('(max-width: 720px)');
  const [f, setF] = useState<Filters>({ ...EMPTY, tour: currentTourId ?? '' });
  const [sort, setSort] = useState<{ k: SortKey; asc: boolean }>({ k: 'issueDate', asc: true });
  const [groupBy, setGroupBy] = useState<GroupBy>('');
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<Filters>) => setF((x) => ({ ...x, ...p }));

  const tourName = (id: string) => tours.find((t) => t.id === id)?.name ?? '';
  const years = [
    ...new Set(all.map((e) => e.issueDate?.slice(0, 4)).filter(Boolean)),
  ].sort() as string[];
  const countries = [...new Set(all.map((e) => e.country).filter(Boolean))] as string[];
  const currencies = [...new Set(all.map((e) => e.currency).filter(Boolean))].sort() as string[];

  const list = useMemo(() => {
    const q = norm(f.q);
    const out = all.filter((e) => {
      if (f.tour && e.tourId !== f.tour) return false;
      if (f.country && e.country !== f.country) return false;
      if (f.currency && e.currency !== f.currency) return false;
      if (f.group && groupOf(e) !== f.group) return false;
      if (f.year && e.issueDate?.slice(0, 4) !== f.year) return false;
      if (f.month && Number(e.issueDate?.slice(5, 7)) !== Number(f.month)) return false;
      if (f.status && statusOf(e, all) !== f.status) return false;
      if (f.from && (!e.issueDate || e.issueDate < f.from)) return false;
      if (f.to && (!e.issueDate || e.issueDate > f.to)) return false;
      if (
        q &&
        !norm(
          [e.docId, e.merchant, e.invoiceNo, e.concept, e.detail, e.items, e.receipt].join(' '),
        ).includes(q)
      )
        return false;
      return true;
    });
    const val = (e: Invoice): string | number => {
      switch (sort.k) {
        case 'total':
          return e.total ?? -Infinity;
        case 'group':
          return groupLabel(e);
        case 'country':
          return e.country ? countryName(e.country) : '';
        case 'status':
          return STATUS_LABEL[statusOf(e, all)];
        case 'issueDate':
          return `${e.issueDate ?? '9999'} ${e.issueTime ?? ''}`;
        default:
          return e[sort.k] ?? '';
      }
    };
    return out.sort((a, b) => {
      const x = val(a);
      const y = val(b);
      const c =
        typeof x === 'number' && typeof y === 'number'
          ? x - y
          : String(x).localeCompare(String(y), 'es');
      return sort.asc ? c : -c;
    });
  }, [all, f, sort]);

  const groups = useMemo(() => {
    if (!groupBy) return [{ key: '', label: '', items: list }];
    const keyOf = (e: Invoice) =>
      groupBy === 'fecha'
        ? (e.issueDate ?? 'Sin fecha')
        : groupBy === 'pais'
          ? e.country
            ? `${flagOf(e.country)} ${countryName(e.country)}`
            : 'Sin país'
          : groupBy === 'categoria'
            ? groupLabel(e)
            : groupBy === 'moneda'
              ? (e.currency ?? 'Sin moneda')
              : tourName(e.tourId);
    const m = new Map<string, Invoice[]>();
    for (const e of list) m.set(keyOf(e), [...(m.get(keyOf(e)) ?? []), e]);
    return [...m.entries()].map(([key, items]) => ({
      key,
      label: groupBy === 'fecha' ? fmtDate(key === 'Sin fecha' ? null : key) : key,
      items,
    }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list, groupBy]);

  const totals = totalsByCurrency(list);
  const ctx = { tours, all, files: files ?? {} };
  const stamp = todayISO();

  const exportXlsx = () =>
    download(baseWorkbook(list, ctx), `Base_facturas_${stamp}.xlsx`, XLSX_MIME);
  const exportZip = async () => {
    setBusy(true);
    try {
      const z = await baseZip(list, ctx, `Base_facturas_${stamp}.xlsx`, getFile, extOf);
      download(z, `Base_facturas_${stamp}_con_documentos.zip`, 'application/zip');
    } catch (e) {
      toast(`No se pudo exportar: ${e instanceof Error ? e.message : String(e)}`, true);
    } finally {
      setBusy(false);
    }
  };

  const th = (k: SortKey, label: string, num = false) => (
    <th
      aria-sort={sort.k === k ? (sort.asc ? 'ascending' : 'descending') : 'none'}
      style={num ? { textAlign: 'right' } : undefined}
    >
      <button type="button" onClick={() => setSort((x) => ({ k, asc: x.k === k ? !x.asc : true }))}>
        {label} {sort.k === k ? (sort.asc ? '▲' : '▼') : ''}
      </button>
    </th>
  );
  const current = all.find((e) => e.id === open);

  return (
    <>
      <div className={s.head}>
        <div>
          <h1>Base consolidada</h1>
          <p>
            {list.length} de {all.length} facturas · montos en su moneda original
          </p>
        </div>
        <div className={s.row}>
          <button type="button" className={s.btn} disabled={!list.length} onClick={exportXlsx}>
            ⇩ Excel
          </button>
          <button
            type="button"
            className={s.primary}
            disabled={!list.length || busy}
            onClick={() => void exportZip()}
          >
            ⇩ ZIP con documentos
          </button>
        </div>
      </div>

      <section className={s.card} aria-label="Filtros">
        <div className={s.filters}>
          <input
            className={`${s.input} ${s.full}`}
            type="search"
            placeholder="Buscar comercio, factura, ID…"
            aria-label="Buscar"
            value={f.q}
            onChange={(e) => set({ q: e.target.value })}
          />
          <select
            className={s.input}
            aria-label="Gira"
            value={f.tour}
            onChange={(e) => set({ tour: e.target.value })}
          >
            <option value="">Todas las giras</option>
            {tours.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          <select
            className={s.input}
            aria-label="País"
            value={f.country}
            onChange={(e) => set({ country: e.target.value })}
          >
            <option value="">Todos los países</option>
            {countries.map((c) => (
              <option key={c} value={c}>
                {countryName(c)}
              </option>
            ))}
          </select>
          <select
            className={s.input}
            aria-label="Moneda"
            value={f.currency}
            onChange={(e) => set({ currency: e.target.value })}
          >
            <option value="">Todas las monedas</option>
            {currencies.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <select
            className={s.input}
            aria-label="Categoría"
            value={f.group}
            onChange={(e) => set({ group: e.target.value })}
          >
            <option value="">Todas las categorías</option>
            {GROUPS.map((g) => (
              <option key={g.k} value={g.k}>
                {g.l}
              </option>
            ))}
          </select>
          <select
            className={s.input}
            aria-label="Año"
            value={f.year}
            onChange={(e) => set({ year: e.target.value })}
          >
            <option value="">Todos los años</option>
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
          <select
            className={s.input}
            aria-label="Mes"
            value={f.month}
            onChange={(e) => set({ month: e.target.value })}
          >
            <option value="">Todos los meses</option>
            {MONTHS.map((m, i) => (
              <option key={m} value={i + 1}>
                {m}
              </option>
            ))}
          </select>
          <select
            className={s.input}
            aria-label="Estado"
            value={f.status}
            onChange={(e) => set({ status: e.target.value as Filters['status'] })}
          >
            <option value="">Todos los estados</option>
            <option value="validated">Validada</option>
            <option value="review">Requiere revisión</option>
            <option value="duplicate">Posible duplicado</option>
          </select>
          <label className={s.field}>
            <span>Desde</span>
            <input
              type="date"
              className={s.input}
              value={f.from}
              onChange={(e) => set({ from: e.target.value })}
            />
          </label>
          <label className={s.field}>
            <span>Hasta</span>
            <input
              type="date"
              className={s.input}
              value={f.to}
              onChange={(e) => set({ to: e.target.value })}
            />
          </label>
          <label className={s.field}>
            <span>Agrupar por</span>
            <select
              className={s.input}
              value={groupBy}
              onChange={(e) => setGroupBy(e.target.value as GroupBy)}
            >
              <option value="">Sin agrupar</option>
              <option value="fecha">Fecha</option>
              <option value="pais">País</option>
              <option value="categoria">Categoría</option>
              <option value="moneda">Moneda</option>
              <option value="gira">Gira</option>
            </select>
          </label>
          {mobile && (
            <label className={s.field}>
              <span>Ordenar por</span>
              <select
                className={s.input}
                value={`${sort.k}:${sort.asc ? 1 : 0}`}
                onChange={(e) => {
                  const [k, a] = e.target.value.split(':');
                  setSort({ k: k as SortKey, asc: a === '1' });
                }}
              >
                <option value="issueDate:1">Fecha ↑</option>
                <option value="issueDate:0">Fecha ↓</option>
                <option value="total:0">Total ↓</option>
                <option value="merchant:1">Comercio A–Z</option>
                <option value="docId:1">ID</option>
              </select>
            </label>
          )}
          <button type="button" className={`${s.btn} ${s.small}`} onClick={() => setF(EMPTY)}>
            Quitar filtros
          </button>
        </div>
      </section>

      <div className={s.grid} style={{ marginBottom: 14 }} aria-label="Totales por moneda">
        {totals.length === 0 && (
          <div className={s.kpi}>
            <span>Total</span>
            <b>—</b>
          </div>
        )}
        {totals.map((t) => (
          <div key={t.currency} className={s.kpi} data-testid="currency-total">
            <span>
              {t.currency} · {t.count} facturas
            </span>
            <b>{fmtAmount(t.total)}</b>
          </div>
        ))}
      </div>

      {list.length === 0 ? (
        <div className={`${s.card} ${s.empty}`}>No hay facturas con estos filtros.</div>
      ) : mobile ? (
        groups.map((g) => (
          <section key={g.key} aria-label={g.label || 'Facturas'}>
            {g.label && (
              <h2 style={{ fontSize: 15, margin: '14px 4px 6px' }}>
                {g.label} · {g.items.length}
              </h2>
            )}
            <ul className={s.cards}>
              {g.items.map((e) => (
                <li key={e.id}>
                  <button type="button" className={s.cardItem} onClick={() => setOpen(e.id)}>
                    <span className={s.grow}>
                      <b>{e.merchant || e.concept || e.docId}</b>
                      <span className={s.muted}>
                        {e.docId} · {fmtDate(e.issueDate)} · {groupLabel(e)}
                      </span>
                      <br />
                      <StatusBadge status={statusOf(e, all)} />
                    </span>
                    <span className={s.amount}>
                      {fmtAmount(e.total)}
                      <br />
                      <span className={s.muted}>{e.currency ?? ''}</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))
      ) : (
        <div className={`${s.card} ${s.tableWrap}`} style={{ padding: 0 }}>
          <table className={s.table}>
            <thead>
              <tr>
                {th('docId', 'ID')}
                {th('issueDate', 'Fecha')}
                {th('merchant', 'Establecimiento')}
                {th('country', 'País')}
                {th('group', 'Categoría')}
                <th>Concepto</th>
                {th('currency', 'Moneda')}
                {th('total', 'Total', true)}
                {th('status', 'Estado')}
              </tr>
            </thead>
            <tbody>
              {groups.map((g) => [
                g.label ? (
                  <tr key={`g-${g.key}`} className={s.groupRow}>
                    <td colSpan={9}>
                      {g.label} · {g.items.length} ·{' '}
                      {totalsByCurrency(g.items)
                        .map((t) => `${fmtAmount(t.total)} ${t.currency}`)
                        .join(' · ')}
                    </td>
                  </tr>
                ) : null,
                ...g.items.map((e) => (
                  <tr
                    key={e.id}
                    tabIndex={0}
                    onClick={() => setOpen(e.id)}
                    onKeyDown={(k) => k.key === 'Enter' && setOpen(e.id)}
                  >
                    <td>{e.docId}</td>
                    <td>
                      {fmtDate(e.issueDate)} {e.issueTime ?? ''}
                    </td>
                    <td className={s.cut}>{e.merchant || '—'}</td>
                    <td>{e.country ? `${flagOf(e.country)} ${e.country}` : '—'}</td>
                    <td>{groupLabel(e)}</td>
                    <td className={s.cut}>{e.concept}</td>
                    <td>{e.currency ?? '—'}</td>
                    <td className={s.num}>{fmtAmount(e.total)}</td>
                    <td>
                      <StatusBadge status={statusOf(e, all)} />
                    </td>
                  </tr>
                )),
              ])}
            </tbody>
          </table>
        </div>
      )}

      {current && (
        <Modal
          title={`${current.docId} · ${tourName(current.tourId)}`}
          wide
          onClose={() => setOpen(null)}
        >
          <InvoiceEditor
            key={editorKey(current)}
            invoice={current}
            all={all}
            onDone={() => setOpen(null)}
          />
        </Modal>
      )}
    </>
  );
}
