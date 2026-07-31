import type { ConfirmDialogViewProps } from './confirmDialog.types';

/** Segunda confirmação para ações que não dão para desfazer. */
export function ConfirmDialogView(props: ConfirmDialogViewProps) {
  const danger = props.tone === 'danger';

  return (
    <div className="modal-backdrop" role="presentation" onClick={props.onCancel}>
      <div
        className="panel modal"
        role="alertdialog"
        aria-modal="true"
        aria-labelledby={props.titleId}
        onClick={(event) => event.stopPropagation()}
      >
        <h2
          className={`panel__title${danger ? ' panel__title--red' : ''}`}
          id={props.titleId}
        >
          {props.title}
        </h2>

        <p className="modal__question">{props.question}</p>
        {props.detail ? <p className="modal__hint">{props.detail}</p> : null}

        <div className="row spread modal__actions">
          <button
            type="button"
            className="button button--ghost"
            ref={props.cancelRef}
            onClick={props.onCancel}
          >
            {props.cancelLabel ?? 'Cancelar'}
          </button>
          <button
            type="button"
            className={`button${danger ? ' button--danger' : ''}`}
            onClick={props.onConfirm}
          >
            {props.confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
