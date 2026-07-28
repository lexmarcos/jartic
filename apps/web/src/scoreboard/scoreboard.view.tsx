import './scoreboard.css';

import { Icon } from '../shared/components/icon';
import type { ScoreboardViewProps } from './scoreboard.types';

export function ScoreboardView(props: ScoreboardViewProps) {
  return (
    <section className="panel panel--tight scoreboard">
      <h2 className="panel__title panel__title--pink">{props.title}</h2>

      {props.isEmpty ? (
        <p className="muted">Ninguém pontuou ainda.</p>
      ) : (
        <ol className="scoreboard__list">
          {props.rows.map((row) => (
            <li
              key={row.playerId}
              className={`scoreboard__row${row.isYou ? ' scoreboard__row--you' : ''}`}
            >
              <span className="scoreboard__position">
                {row.medalTone ? (
                  <Icon
                    name="trophy"
                    className={`scoreboard__medal scoreboard__medal--${row.medalTone}`}
                  />
                ) : (
                  `${row.position}º`
                )}
              </span>
              <span className="scoreboard__name">{row.nickname}</span>
              <span className="scoreboard__score">{row.score}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
