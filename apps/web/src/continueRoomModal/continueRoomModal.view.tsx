import './continueRoomModal.css';

import type { ContinueRoomModalViewProps } from './continueRoomModal.types';

export function ContinueRoomModalView(props: ContinueRoomModalViewProps) {
  return (
    <div className="modal-backdrop" role="presentation" onClick={props.onCancel}>
      <div
        className="panel modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="continue-modal-title"
        onClick={(event) => event.stopPropagation()}
      >
        <h2 className="panel__title panel__title--green" id="continue-modal-title">
          Continuar sala
        </h2>

        <p className="modal__question">
          {props.canChangeTheme
            ? 'Deseja continuar com o mesmo tema ou escolher um novo?'
            : 'Deseja jogar outra partida no modo Cores?'}
        </p>

        {props.canChangeTheme ? (
          <div
            className="modal__choices"
            role="radiogroup"
            aria-label="Tema da próxima partida"
          >
            <button
              type="button"
              role="radio"
              aria-checked={props.mode === 'sameTheme'}
              className={`button${props.mode === 'sameTheme' ? '' : ' button--ghost'}`}
              onClick={() => props.onSelectMode('sameTheme')}
            >
              Mesmo tema
            </button>
            <button
              type="button"
              role="radio"
              aria-checked={props.mode === 'newTheme'}
              className={`button${props.mode === 'newTheme' ? '' : ' button--ghost'}`}
              onClick={() => props.onSelectMode('newTheme')}
            >
              Novo tema
            </button>
          </div>
        ) : null}

        {!props.canChangeTheme ? (
          <p className="modal__hint">
            O assunto continuará sendo <strong>Cores</strong>.
          </p>
        ) : props.mode === 'sameTheme' ? (
          <p className="modal__hint">
            Tema atual: <strong>{props.currentTheme}</strong>. A IA vai gerar palavras inéditas
            — nenhuma das já usadas se repete.
          </p>
        ) : (
          <div className="field modal__field">
            <label className="field__label" htmlFor="continue-theme">
              Novo tema
            </label>
            <input
              id="continue-theme"
              className="input"
              value={props.theme}
              maxLength={120}
              autoFocus
              placeholder="Ex.: Personagens de desenhos dos anos 90"
              onChange={(event) => props.onThemeChange(event.target.value)}
            />
            {props.error ? <p className="field__error">{props.error}</p> : null}
          </div>
        )}

        <div className="row spread modal__actions">
          <button type="button" className="button button--ghost" onClick={props.onCancel}>
            Cancelar
          </button>
          <button type="button" className="button button--success" onClick={props.onConfirm}>
            Continuar
          </button>
        </div>
      </div>
    </div>
  );
}
