import './toast.css';

import { Icon } from '../icon';
import type { ToastProps, ToastViewportProps } from './toast.types';

export function ToastViewport(props: ToastViewportProps) {
  return (
    <div className="toast-viewport" aria-live="polite" aria-relevant="additions text">
      {props.children}
    </div>
  );
}

export function Toast(props: ToastProps) {
  const tone = props.tone ?? 'info';

  return (
    <div
      className={`toast toast--${tone}`}
      role={tone === 'error' ? 'alert' : 'status'}
      aria-atomic="true"
    >
      <Icon className="toast__icon" name={tone === 'error' ? 'alert' : 'info'} />
      <span className="toast__message">{props.message}</span>
      {props.onDismiss ? (
        <button
          type="button"
          className="toast__dismiss"
          aria-label="Fechar aviso"
          onClick={props.onDismiss}
        >
          <Icon name="close" />
        </button>
      ) : null}
    </div>
  );
}
