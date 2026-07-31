import './podium.css';

import { Countdown } from '../shared/components/countdown';
import { Scoreboard } from '../scoreboard';
import { TrophyBadge } from '../shared/components/trophyBadge';
import type { PodiumViewProps } from './podium.types';

/*
 * Confete: papelzinho fixo, sem sorteio a cada render — a chuva precisa cair
 * igual toda vez que a tela monta, senão o React remonta peças no meio do voo.
 */
const CONFETTI = [
  { left: 6, delay: 0, duration: 2.6, tone: 'a', spin: 220 },
  { left: 14, delay: 0.35, duration: 3.1, tone: 'b', spin: -180 },
  { left: 22, delay: 0.12, duration: 2.4, tone: 'c', spin: 300 },
  { left: 30, delay: 0.6, duration: 2.9, tone: 'a', spin: -260 },
  { left: 38, delay: 0.05, duration: 3.3, tone: 'd', spin: 160 },
  { left: 46, delay: 0.45, duration: 2.5, tone: 'b', spin: -320 },
  { left: 54, delay: 0.2, duration: 3, tone: 'c', spin: 240 },
  { left: 62, delay: 0.7, duration: 2.7, tone: 'd', spin: -200 },
  { left: 70, delay: 0.1, duration: 3.2, tone: 'a', spin: 280 },
  { left: 78, delay: 0.5, duration: 2.6, tone: 'b', spin: -140 },
  { left: 86, delay: 0.28, duration: 3.05, tone: 'c', spin: 200 },
  { left: 94, delay: 0.62, duration: 2.45, tone: 'd', spin: -300 },
];

export function PodiumView(props: PodiumViewProps) {
  return (
    <section className="panel podium">
      <h2 className="panel__title panel__title--orange">Fim de partida!</h2>

      <div className="podium__confetti" aria-hidden="true">
        {CONFETTI.map((piece, index) => (
          <span
            key={index}
            className={`podium__confetti-piece podium__confetti-piece--${piece.tone}`}
            style={{
              left: `${piece.left}%`,
              animationDelay: `${piece.delay}s`,
              animationDuration: `${piece.duration}s`,
              '--confetti-spin': `${piece.spin}deg`,
            } as React.CSSProperties}
          />
        ))}
      </div>

      {props.winnerNames.length > 1 ? (
        <p className="notice notice--info" role="status">
          Empate! Vencedores: {props.winnerNames.join(', ')}.
        </p>
      ) : null}

      <ol className="podium__steps">
        {props.steps.map((step) => (
          <li
            key={step.place}
            className={`podium__step ${step.heightClass}`}
            style={{ animationDelay: `${step.delayMs}ms` } as React.CSSProperties}
          >
            <TrophyBadge place={step.place} delayMs={step.delayMs} />
            <span className="podium__name">{step.entry.nickname}</span>
            <span className="podium__score">{step.entry.score} pts</span>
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
