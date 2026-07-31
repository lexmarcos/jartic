import './podium.css';

import { Countdown } from '../shared/components/countdown';
import { Icon } from '../shared/components/icon';
import { Scoreboard } from '../scoreboard';
import type { PodiumViewProps } from './podium.types';

export function PodiumView(props: PodiumViewProps) {
  return (
    <section className="panel podium">
      <h2 className="panel__title panel__title--orange">Fim de partida!</h2>

      {props.winnerNames.length > 1 ? (
        <p className="notice notice--info" role="status">
          Empate! Vencedores: {props.winnerNames.join(', ')}.
        </p>
      ) : null}

      <ol className="podium__steps">
        {props.steps.map((step) => (
          <li key={step.place} className={`podium__step ${step.heightClass}`}>
            <span
              className={`podium__medal podium__medal--${step.medalTone}`}
              aria-hidden="true"
            >
              <Icon name="trophy" />
            </span>
            <span className="podium__name">{step.entry ? step.entry.nickname : '—'}</span>
            <span className="podium__score">{step.entry ? `${step.entry.score} pts` : ''}</span>
            <span className="podium__place">{step.place}º</span>
          </li>
        ))}
      </ol>

      <Scoreboard
        entries={props.scoreboard}
        currentPlayerId={props.currentPlayerId}
        title="Ranking completo"
      />

      {props.isPreparing ? (
        <p className="notice notice--info podium__status" role="status">
          Preparando os próximos desenhos...
        </p>
      ) : props.isLeader ? (
        <div className="podium__leader">
          <div className="podium__actions">
            <button
              type="button"
              className="button button--danger"
              onClick={props.onFinishRoom}
            >
              Finalizar sala
            </button>
            <button
              type="button"
              className="button button--success"
              onClick={props.onContinueRoom}
            >
              Continuar sala
            </button>
          </div>
          <div className="podium__timer">
            <Countdown
              endsAt={props.decisionEndsAt}
              serverOffsetMs={props.serverOffsetMs}
              totalSeconds={60}
              label="A sala será finalizada automaticamente em"
            />
          </div>
        </div>
      ) : (
        <div className="podium__waiting">
          <p className="muted">O líder está decidindo se a sala continua.</p>
          <Countdown
            endsAt={props.decisionEndsAt}
            serverOffsetMs={props.serverOffsetMs}
            totalSeconds={60}
            label="Fecha automaticamente em"
          />
        </div>
      )}
    </section>
  );
}
