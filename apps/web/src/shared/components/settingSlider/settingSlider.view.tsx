import type { CSSProperties } from 'react';

export type SettingSliderProps = {
  id: string;
  label: string;
  value: number;
  valueLabel: string;
  min: number;
  max: number;
  step: number;
  hint?: string;
  error?: string;
  disabled?: boolean;
  onChange: (value: number) => void;
};

/**
 * Controle de ajuste da partida. O valor fica sempre visível: quem monta a
 * sala precisa ler "90s", não contar entradas de um spinner.
 *
 * Compartilhado entre a criação da sala e o lobby para que os dois ajustes
 * sejam literalmente o mesmo controle.
 */
export function SettingSliderView(props: SettingSliderProps) {
  const fill = ((props.value - props.min) / (props.max - props.min)) * 100;
  const hintId = `${props.id}-hint`;

  return (
    <div className={`setting${props.disabled ? ' setting--locked' : ''}`}>
      <div className="setting__head">
        <label className="field__label" htmlFor={props.id}>
          {props.label}
        </label>
        {/* O próprio range já anuncia o valor: o número aqui é só visual. */}
        <output className="setting__value" htmlFor={props.id} aria-hidden="true">
          {props.valueLabel}
        </output>
      </div>

      <input
        id={props.id}
        className="slider"
        type="range"
        min={props.min}
        max={props.max}
        step={props.step}
        value={props.value}
        disabled={props.disabled}
        style={{ '--slider-fill': `${fill}%` } as CSSProperties}
        aria-describedby={props.hint || props.error ? hintId : undefined}
        onChange={(event) => props.onChange(Number(event.target.value))}
      />

      {props.error ? (
        <p className="field__error" id={hintId}>
          {props.error}
        </p>
      ) : props.hint ? (
        <p className="field__hint" id={hintId}>
          {props.hint}
        </p>
      ) : null}
    </div>
  );
}
