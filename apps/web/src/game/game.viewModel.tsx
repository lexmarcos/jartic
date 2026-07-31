import { useGameModel } from './game.model';
import { useGameMusic } from './game.music';
import { GameView } from './game.view';

export function GameViewModel() {
  const model = useGameModel();
  const music = useGameMusic();
  const snapshot = model.snapshot;

  if (!snapshot) return null;

  return (
    <GameView
      roomName={snapshot.room.name}
      theme={snapshot.room.theme}
      roundNumber={snapshot.room.roundNumber}
      scoreTarget={snapshot.room.settings.scoreTarget}
      round={model.round}
      isDrawer={model.isDrawer}
      wordDisplay={model.wordDisplay}
      hintDisplay={model.hintDisplay}
      wordChoices={model.wordChoices}
      colorChoices={model.colorChoices}
      colorRound={model.colorRound}
      isSubmittingColorChoice={model.isSubmittingColorChoice}
      gameMode={model.gameMode}
      canRequestHint={model.canRequestHint}
      hintsUsed={model.hintsUsed}
      maxHints={model.maxHints}
      timerEndsAt={model.timer.endsAt}
      timerTotalSeconds={model.timer.total}
      serverOffsetMs={model.connection.serverOffsetMs}
      players={snapshot.players}
      currentPlayerId={snapshot.you.id}
      isLeader={snapshot.you.isLeader}
      canGuess={model.canGuess}
      hasGuessed={snapshot.you.hasGuessed}
      messages={model.connection.chat}
      guessFeedback={model.connection.guessFeedback}
      roundResult={model.connection.roundResult}
      topicVote={model.topicVote}
      hasRespondedToVote={model.hasRespondedToVote}
      isSubmittingVote={model.isSubmittingVote}
      musicMuted={music.musicMuted}
      chatDisabled={model.connection.connection !== 'open'}
      send={model.connection.send}
      subscribeToDrawing={model.connection.subscribeToDrawing}
      onSendMessage={model.handleSendMessage}
      onChooseWord={model.handleChooseWord}
      onChooseTargetColor={model.handleChooseTargetColor}
      onRequestHint={model.handleRequestHint}
      onSubmitTopicVote={model.handleSubmitTopicVote}
      onToggleMusic={music.toggleMusic}
      onKick={model.handleKick}
      onLeave={model.handleLeave}
    />
  );
}
