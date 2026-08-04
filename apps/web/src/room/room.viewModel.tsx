import { useEffect } from 'react';

import { ConnectionBanner } from '../shared/components/connectionBanner';
import { Toast, ToastViewport } from '../shared/components/toast';
import { ContinueRoomModal } from '../continueRoomModal';
import { GamePage } from '../game';
import { LobbyPage } from '../lobby';
import { Podium } from '../podium';
import { RoomClosedPage } from '../roomClosed';
import { RoomConnectionProvider } from '../services/roomConnection';
import { WordSubmissionPage } from '../wordSubmission';
import { useRoomSessionModel, useRoomStageModel } from './room.model';
import { useRoomSounds } from './room.sounds';
import { RoomJoinView } from './room.view';

/** Casca da sala: garante sessão e monta a conexão em tempo real. */
export function RoomViewModel() {
  const model = useRoomSessionModel();

  // Título descritivo por rota: links de convite de sala compartilhados
  // (WhatsApp etc.) herdam o título da aba em vez do genérico do index.html.
  useEffect(() => {
    const previous = document.title;
    document.title = model.roomId ? `Sala ${model.roomId} — Jartic` : previous;
    return () => {
      document.title = previous;
    };
  }, [model.roomId]);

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
  useRoomSounds(connection);

  useEffect(() => {
    if (!connection.lastError) return;
    const timer = window.setTimeout(connection.dismissError, 5_000);
    return () => window.clearTimeout(timer);
  }, [connection.lastError, connection.dismissError]);

  useEffect(() => {
    if (!connection.notice) return;
    const timer = window.setTimeout(connection.dismissNotice, 5_000);
    return () => window.clearTimeout(timer);
  }, [connection.notice, connection.dismissNotice]);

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
      <ToastViewport>
        <ConnectionBanner status={connection.connection} onRetry={connection.retry} />
        {connection.lastError ? (
          <Toast
            message={connection.lastError}
            tone="error"
            onDismiss={connection.dismissError}
          />
        ) : null}
        {connection.notice ? (
          <Toast message={connection.notice} onDismiss={connection.dismissNotice} />
        ) : null}
      </ToastViewport>

      {model.stage === 'loading' ? (
        <main className="shell">
          <p className="panel" role="status">
            Entrando na sala...
          </p>
        </main>
      ) : null}

      {model.stage === 'lobby' ? <LobbyPage /> : null}
      {model.stage === 'wordSubmission' ? <WordSubmissionPage /> : null}
      {model.stage === 'game' ? <GamePage /> : null}

      {model.stage === 'podium' && connection.snapshot ? (
        <main className="shell stack">
          <Podium
            podium={connection.gameResult?.podium ?? []}
            winnerIds={
              connection.gameResult?.winnerIds ?? connection.snapshot.room.winnerIds
            }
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
        canChangeTheme={connection.snapshot?.room.settings.gameMode !== 'colors'}
        onCancel={model.handleCloseContinueModal}
        onConfirm={model.handleConfirmContinue}
      />
    </>
  );
}
