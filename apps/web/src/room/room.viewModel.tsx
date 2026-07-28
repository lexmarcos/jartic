import { ConnectionBanner } from '../shared/components/connectionBanner';
import { ContinueRoomModal } from '../continueRoomModal';
import { GamePage } from '../game';
import { LobbyPage } from '../lobby';
import { Podium } from '../podium';
import { RoomClosedPage } from '../roomClosed';
import { RoomConnectionProvider } from '../services/roomConnection';
import { useRoomSessionModel, useRoomStageModel } from './room.model';
import { RoomJoinView } from './room.view';

/** Casca da sala: garante sessão e monta a conexão em tempo real. */
export function RoomViewModel() {
  const model = useRoomSessionModel();

  if (!model.session) {
    return (
      <RoomJoinView
        room={model.room}
        roomId={model.roomId}
        nickname={model.nickname}
        error={model.error}
        isLoading={model.isLoading}
        isJoining={model.isJoining}
        loadError={model.loadError}
        onNicknameChange={model.handleNicknameChange}
        onJoin={model.handleJoin}
        onGoHome={model.handleGoHome}
      />
    );
  }

  return (
    <RoomConnectionProvider roomId={model.roomId} session={model.session}>
      <RoomStageViewModel />
    </RoomConnectionProvider>
  );
}

/** Escolhe a tela conforme o estado oficial da sala. */
function RoomStageViewModel() {
  const model = useRoomStageModel();
  const { connection } = model;

  if (model.stage === 'closed') {
    return (
      <RoomClosedPage
        message={connection.closed?.message ?? 'Esta sala não existe mais.'}
        reason={connection.closed?.reason ?? null}
      />
    );
  }

  return (
    <>
      <div className="shell room-banner">
        <ConnectionBanner status={connection.connection} />
        {connection.lastError ? (
          <p className="notice notice--error" role="alert" onClick={connection.dismissError}>
            {connection.lastError}
          </p>
        ) : null}
      </div>

      {model.stage === 'loading' ? (
        <main className="shell">
          <p className="panel" role="status">
            Entrando na sala...
          </p>
        </main>
      ) : null}

      {model.stage === 'lobby' ? <LobbyPage /> : null}
      {model.stage === 'game' ? <GamePage /> : null}

      {model.stage === 'podium' && connection.snapshot ? (
        <main className="shell stack">
          <Podium
            podium={connection.gameResult?.podium ?? []}
            scoreboard={connection.gameResult?.scoreboard ?? connection.snapshot.scoreboard}
            currentPlayerId={connection.snapshot.you.id}
            isLeader={connection.snapshot.you.isLeader}
            isPreparing={model.isPreparing}
            decisionEndsAt={connection.snapshot.phaseEndsAt}
            serverOffsetMs={connection.serverOffsetMs}
            onFinishRoom={model.handleFinishRoom}
            onContinueRoom={model.handleOpenContinueModal}
          />
        </main>
      ) : null}

      <ContinueRoomModal
        open={model.continueModalOpen}
        currentTheme={connection.snapshot?.room.theme ?? ''}
        onCancel={model.handleCloseContinueModal}
        onConfirm={model.handleConfirmContinue}
      />
    </>
  );
}
