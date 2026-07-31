import { useLobbyModel } from './lobby.model';
import { LobbyView } from './lobby.view';

export function LobbyViewModel() {
  const model = useLobbyModel();
  const snapshot = model.snapshot;

  if (!snapshot || !model.settings) return null;

  return (
    <LobbyView
      roomName={snapshot.room.name}
      theme={snapshot.room.theme}
      code={snapshot.room.code}
      settings={model.settings}
      players={snapshot.players}
      currentPlayerId={snapshot.you.id}
      isLeader={snapshot.you.isLeader}
      isPreparing={model.isPreparing}
      canStart={model.canStart}
      startHint={model.startHint}
      generationError={snapshot.generationError}
      linkCopied={model.linkCopied}
      pendingExit={model.pendingExit}
      onCopyLink={model.handleCopyLink}
      onStart={model.handleStart}
      onAskLeave={model.handleAskLeave}
      onAskFinishRoom={model.handleAskFinishRoom}
      onCancelExit={model.handleCancelExit}
      onConfirmExit={model.handleConfirmExit}
      onKick={model.handleKick}
      onChangeSetting={model.handleChangeSetting}
      onToggleSetting={model.handleToggleSetting}
    />
  );
}
