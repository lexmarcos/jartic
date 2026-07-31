import './game.css';

import { GameCanvas } from '../gameCanvas';
import { GameChat } from '../gameChat';
import { PlayerList } from '../playerList';
import { MusicToggle } from './game.musicToggle';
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
              <div className="game__round-stats">
                <span className="game__round">
                  <span>Rodada</span>
                  <strong>{props.roundNumber}</strong>
                </span>
                <span className="game__round">
                  <span>Meta</span>
                  <strong>{props.scoreTarget} pts</strong>
                </span>
              </div>
              <div className="game__room-controls">
                <MusicToggle muted={props.musicMuted} onToggle={props.onToggleMusic} />
                <button
                  type="button"
                  className="button button--small button--ghost"
                  onClick={props.onLeave}
                >
                  Sair
                </button>
              </div>
            </div>
          </section>
        </aside>

        <div className={`game__main${canDraw ? ' game__main--drawing' : ''}`}>
          <GameCanvas
            canDraw={canDraw}
            isDrawer={props.isDrawer}
            roundPhase={props.round?.phase ?? null}
            drawerName={props.round?.drawerName ?? null}
            drawerWord={props.isDrawer ? props.wordDisplay : null}
            hintDisplay={props.hintDisplay}
            wordChoices={props.wordChoices}
            canRequestHint={props.canRequestHint}
            hintsUsed={props.hintsUsed}
            maxHints={props.maxHints}
            roundResult={props.roundResult}
            topicVote={props.topicVote}
            hasRespondedToVote={props.hasRespondedToVote}
            isSubmittingVote={props.isSubmittingVote}
            timerEndsAt={props.timerEndsAt}
            timerTotalSeconds={props.timerTotalSeconds}
            serverOffsetMs={props.serverOffsetMs}
            send={props.send}
            subscribeToDrawing={props.subscribeToDrawing}
            onChooseWord={props.onChooseWord}
            onRequestHint={props.onRequestHint}
            onSubmitTopicVote={props.onSubmitTopicVote}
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
