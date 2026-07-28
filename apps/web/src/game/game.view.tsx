import './game.css';

import { Countdown } from '../shared/components/countdown';
import { GameCanvas } from '../gameCanvas';
import { GameChat } from '../gameChat';
import { PlayerList } from '../playerList';
import { Scoreboard } from '../scoreboard';
import type { GameViewProps } from './game.types';

export function GameView(props: GameViewProps) {
  return (
    <main className="shell stack game">
      <section className="panel panel--tight game__bar">
        <div className="game__bar-block">
          <span className="game__bar-label">Rodada</span>
          <strong>
            {props.roundNumber}/{props.totalRounds}
          </strong>
        </div>

        <div className="game__word">
          <span className="game__bar-label">{props.isDrawer ? 'Sua palavra' : 'Palavra'}</span>
          <strong className="game__word-value">{props.wordDisplay || '???'}</strong>
          <span className="game__word-help">{props.wordHelp}</span>
        </div>

        <Countdown
          endsAt={props.timerEndsAt}
          serverOffsetMs={props.serverOffsetMs}
          totalSeconds={props.timerTotalSeconds}
          label={props.timerLabel}
        />

        <button
          type="button"
          className="button button--small button--ghost"
          onClick={props.onLeave}
        >
          Sair
        </button>
      </section>

      {props.roundResult ? (
        <section className="panel game__results" role="status">
          <h2 className="panel__title panel__title--pink">Fim da rodada</h2>
          <p className="game__results-word">
            A palavra era <strong>{props.roundResult.word}</strong>
          </p>
          <p className="muted">
            {props.roundResult.drawerName} desenhou e ganhou {props.roundResult.drawerPoints}{' '}
            pontos.
          </p>

          {props.roundResult.hits.length > 0 ? (
            <ul className="game__hits">
              {props.roundResult.hits.map((hit) => (
                <li key={hit.playerId}>
                  <span className="badge badge--green">{hit.position}º</span> {hit.nickname}{' '}
                  <strong>+{hit.points}</strong>
                </li>
              ))}
            </ul>
          ) : (
            <p className="game__hits-empty">Ninguém acertou dessa vez.</p>
          )}
        </section>
      ) : null}

      <div className="game__layout">
        <div className="game__main">
          <GameCanvas
            canDraw={props.isDrawer && props.round?.phase === 'drawing'}
            drawerName={props.round?.drawerName ?? null}
            send={props.send}
            subscribeToDrawing={props.subscribeToDrawing}
          />
          <GameChat
            messages={props.messages}
            currentPlayerId={props.currentPlayerId}
            canGuess={props.canGuess}
            isDrawer={props.isDrawer}
            hasGuessed={props.hasGuessed}
            guessFeedback={props.guessFeedback}
            disabled={props.chatDisabled}
            onSend={props.onSendMessage}
          />
        </div>

        <aside className="game__aside">
          <PlayerList
            players={props.players}
            currentPlayerId={props.currentPlayerId}
            canKick={props.isLeader}
            onKick={props.onKick}
          />
          <Scoreboard entries={props.scoreboard} currentPlayerId={props.currentPlayerId} />
          <section className="panel panel--tight">
            <h2 className="panel__title">Tema da sala</h2>
            <p className="game__theme">{props.theme}</p>
            <p className="muted">{props.roomName}</p>
          </section>
        </aside>
      </div>
    </main>
  );
}
