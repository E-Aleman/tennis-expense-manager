import { useState } from 'react';
import { fmtAmount, fmtRate } from '../../domain/money.ts';
import type { AppliedRate } from '../../domain/types.ts';
import { rateFromInput } from '../../liquidation/rates.ts';
import s from '../ui.module.css';

interface Props {
  currency: string;
  /** Monto para la vista previa (en la moneda original). */
  amount: number | null;
  initial: AppliedRate | null;
  onChange: (r: AppliedRate | null) => void;
  label?: string;
}

/**
 * Tipo de cambio en cualquiera de los dos modos, con vista previa:
 * «CRC por 1 USD» (p. ej. 510) o «USD por 1 CRC» (p. ej. 0.00196).
 */
export function RateInput({ currency, amount, initial, onChange, label }: Props) {
  const [mode, setMode] = useState<AppliedRate['mode']>(initial?.mode ?? 'localPerUsd');
  const [text, setText] = useState(initial ? String(initial.input) : '');
  const rate = rateFromInput(text, mode);

  if (currency === 'USD')
    return <p className={s.muted}>USD es la moneda base: tipo de cambio = 1.</p>;

  const update = (t: string, m: AppliedRate['mode']) => {
    setText(t);
    setMode(m);
    onChange(rateFromInput(t, m));
  };
  const switchMode = (m: AppliedRate['mode']) => {
    if (m === mode) return;
    // Convierte lo escrito al otro modo para no perderlo.
    update(
      rate
        ? fmtRate(m === 'localPerUsd' ? 1 / rate.usdPerUnit : rate.usdPerUnit).replace(/,/g, '')
        : text,
      m,
    );
  };

  return (
    <div className={s.field}>
      <span>{label ?? 'Tipo de cambio aplicado'}</span>
      <div className={s.row} role="radiogroup" aria-label="Forma de escribir el tipo de cambio">
        <button
          type="button"
          role="radio"
          aria-checked={mode === 'localPerUsd'}
          className={mode === 'localPerUsd' ? s.chipOn : s.chip}
          onClick={() => switchMode('localPerUsd')}
        >
          {currency} por 1 USD
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={mode === 'usdPerLocal'}
          className={mode === 'usdPerLocal' ? s.chipOn : s.chip}
          onClick={() => switchMode('usdPerLocal')}
        >
          USD por 1 {currency}
        </button>
      </div>
      <input
        className={s.input}
        inputMode="decimal"
        aria-label={`Tipo de cambio (${mode === 'localPerUsd' ? `${currency} por 1 USD` : `USD por 1 ${currency}`})`}
        value={text}
        onChange={(e) => update(e.target.value, mode)}
        placeholder={mode === 'localPerUsd' ? 'Ej.: 510' : 'Ej.: 0.00196'}
      />
      {rate ? (
        <span className={s.ok} style={{ margin: '4px 0 0' }} data-testid="rate-preview">
          1 USD = {fmtRate(1 / rate.usdPerUnit)} {currency} · 1 {currency} ={' '}
          {fmtRate(rate.usdPerUnit)} USD
          {amount != null &&
            ` · ${fmtAmount(amount)} ${currency} = ${fmtAmount(amount * rate.usdPerUnit)} USD`}
        </span>
      ) : (
        text && (
          <span className={s.err} style={{ margin: '4px 0 0' }}>
            Escribe un número mayor que 0.
          </span>
        )
      )}
    </div>
  );
}
