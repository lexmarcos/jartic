import './playerList.css';

import type { PlayerListViewProps } from './playerList.types';

export function PlayerListView(props: PlayerListViewProps) {
  return (
    <section className="panel panel--tight player-list">
      <h2 className="panel__title panel__title--green">
        <span>Jogadores</span>
        {props.maxPlayers !== null ? (
          <span className="badge">
            {props.rows.length}/{props.maxPlayers}
          </span>
        ) : null}
      </h2>

      <ul className="player-list__items">
        {props.rows.map((player) => (
          <li
            key={player.id}
            className={`player-list__item${player.connected ? '' : ' player-list__item--away'}`}
          >
            <span className="player-list__marks" aria-hidden="true">
              {player.isLeader ? '👑' : ''}
              {player.isDrawing ? '✏️' : ''}
              {player.hasGuessed ? '✅' : ''}
            </span>

            <span className="player-list__name">
              {player.nickname}
              {player.isYou ? <span className="badge badge--blue">você</span> : null}
              {!player.connected ? <span className="badge badge--grey">offline</span> : null}
            </span>

            <span className="player-list__score">{player.score}</span>

            {player.kickable ? (
              <button
                type="button"
                className="button button--small button--danger"
                aria-label={`Remover ${player.nickname} da sala`}
                onClick={() => props.onKick(player.id)}
              >
                ✕
              </button>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
