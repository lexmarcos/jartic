import { useLobbyModel } from './lobby.model';
import { LobbyView } from './lobby.view';

export function LobbyViewModel() {
  const model = useLobbyModel();
  const snapshot = model.snapshot;

  if (!snapshot) return null;

  return (
    <LobbyView
      roomName={snapshot.room.name}
      theme={snapshot.room.theme}
      code={snapshot.room.code}
      settings={snapshot.room.settings}
      players={snapshot.players}
      currentPlayerId={snapshot.you.id}
      isLeader={snapshot.you.isLeader}
      isPreparing={model.isPreparing}
      canStart={model.canStart}
      startHint={model.startHint}
      generationError={snapshot.generationError}
      linkCopied={model.linkCopied}
      onCopyLink={model.handleCopyLink}
      onStart={model.handleStart}
      onLeave={model.handleLeave}
      onFinishRoom={model.handleFinishRoom}
      onKick={model.handleKick}
      onChangeSetting={model.handleChangeSetting}
      onChangeMode={model.handleChangeMode}
      onToggleSetting={model.handleToggleSetting}
    />
  );
}
