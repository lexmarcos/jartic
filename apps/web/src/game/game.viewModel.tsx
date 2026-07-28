import { useGameModel } from './game.model';
import { GameView } from './game.view';

export function GameViewModel() {
  const model = useGameModel();
  const snapshot = model.snapshot;

  if (!snapshot) return null;

  return (
    <GameView
      roomName={snapshot.room.name}
      theme={snapshot.room.theme}
      roundNumber={snapshot.room.roundNumber}
      totalRounds={snapshot.room.totalRounds}
      round={model.round}
      isDrawer={model.isDrawer}
      wordDisplay={model.wordDisplay}
      wordHelp={model.wordHelp}
      timerEndsAt={model.timer.endsAt}
      timerTotalSeconds={model.timer.total}
      timerLabel={model.timer.label}
      serverOffsetMs={model.connection.serverOffsetMs}
      players={snapshot.players}
      scoreboard={snapshot.scoreboard}
      currentPlayerId={snapshot.you.id}
      isLeader={snapshot.you.isLeader}
      canGuess={model.canGuess}
      hasGuessed={snapshot.you.hasGuessed}
      messages={model.connection.chat}
      guessFeedback={model.connection.guessFeedback}
      roundResult={model.connection.roundResult}
      chatDisabled={model.connection.connection !== 'open'}
      send={model.connection.send}
      subscribeToDrawing={model.connection.subscribeToDrawing}
      onSendMessage={model.handleSendMessage}
      onKick={model.handleKick}
      onLeave={model.handleLeave}
    />
  );
}
