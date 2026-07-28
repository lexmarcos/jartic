import './game.css';

import { GameCanvas } from '../gameCanvas';
import { GameChat } from '../gameChat';
import { PlayerList } from '../playerList';
import type { GameViewProps } from './game.types';

export function GameView(props: GameViewProps) {
  const canDraw = props.isDrawer && props.round?.phase === 'drawing';

  return (
    <main className="shell stack game">
      <div className="game__layout">
        <aside className="game__sidebar">
          <PlayerList
            players={props.players}
            currentPlayerId={props.currentPlayerId}
            canKick={props.isLeader}
            onKick={props.onKick}
          />
          <section className="panel panel--tight">
            <h2 className="panel__title">Tema da sala</h2>
            <p className="game__theme">{props.theme}</p>
            <p className="muted">{props.roomName}</p>
            <div className="game__theme-actions">
              <span className="game__round">
                <span>Rodada</span>
                <strong>
                  {props.roundNumber}/{props.totalRounds}
                </strong>
              </span>
              <button
                type="button"
                className="button button--small button--ghost"
                onClick={props.onLeave}
              >
                Sair
              </button>
            </div>
          </section>
        </aside>

        <div className={`game__main${canDraw ? ' game__main--drawing' : ''}`}>
          <GameCanvas
            canDraw={canDraw}
            drawerName={props.round?.drawerName ?? null}
            drawerWord={props.isDrawer ? props.wordDisplay : null}
            roundResult={props.roundResult}
            timerEndsAt={props.timerEndsAt}
            timerTotalSeconds={props.timerTotalSeconds}
            serverOffsetMs={props.serverOffsetMs}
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
      </div>
    </main>
  );
}
