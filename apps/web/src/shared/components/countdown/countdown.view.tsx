import './countdown.css';

import type { CountdownViewProps } from './countdown.types';

export function CountdownView(props: CountdownViewProps) {
  return (
    <div className={props.urgent ? 'countdown countdown--urgent' : 'countdown'}>
      <div className="countdown__readout">
        {props.label ? <span className="countdown__label">{props.label}</span> : null}
        <strong className="countdown__seconds" aria-live="polite">
          {props.secondsLeft}s
        </strong>
      </div>
      {props.showBar ? (
        <div
          className="countdown__track"
          role="progressbar"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(props.progress * 100)}
        >
          <div className="countdown__fill" style={{ width: `${props.progress * 100}%` }} />
        </div>
      ) : null}
    </div>
  );
}
