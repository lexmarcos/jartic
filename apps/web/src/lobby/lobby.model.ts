import { useCallback, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { useRoomConnection } from '../services/roomConnection/roomConnection.context';
import { clearSession } from '../services/session';
import type { GameMode } from '../services/protocol/events';

const MIN_PLAYERS = 2;

/** Regras do lobby: configurações, convite, início e saída da sala. */
export function useLobbyModel() {
  const connection = useRoomConnection();
  const navigate = useNavigate();
  const [linkCopied, setLinkCopied] = useState(false);

  const snapshot = connection.snapshot;

  const handleCopyLink = useCallback(() => {
    const link = `${window.location.origin}/room/${connection.roomId}`;
    const done = () => {
      setLinkCopied(true);
      window.setTimeout(() => setLinkCopied(false), 2500);
    };

    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(link).then(done).catch(done);
    } else {
      done();
    }
  }, [connection.roomId]);

  const handleStart = useCallback(() => {
    connection.send({ type: 'start_game' });
  }, [connection]);

  const handleLeave = useCallback(() => {
    connection.send({ type: 'leave_room' });
    clearSession(connection.roomId);
    navigate('/', { replace: true });
  }, [connection, navigate]);

  const handleFinishRoom = useCallback(() => {
    const confirmed = window.confirm(
      'Finalizar a sala agora? Todos serão desconectados e nada será salvo.',
    );
    if (confirmed) {
      connection.send({ type: 'finish_room' });
    }
  }, [connection]);

  const handleKick = useCallback(
    (playerId: string) => {
      connection.send({ type: 'kick_player', playerId });
    },
    [connection],
  );

  const handleChangeSetting = useCallback(
    (
      field:
        | 'scoreTarget'
        | 'roundDurationSeconds'
        | 'maxPlayers'
        | 'maxWordsPerPlayer',
      value: number,
    ) => {
      if (!Number.isFinite(value)) return;
      connection.send({ type: 'update_settings', settings: { [field]: value } });
    },
    [connection],
  );

  const handleChangeMode = useCallback(
    (gameMode: GameMode) => {
      connection.send({ type: 'update_settings', settings: { gameMode } });
    },
    [connection],
  );

  const handleToggleSetting = useCallback(
    (field: 'isPublic' | 'allowJoinInProgress', value: boolean) => {
      connection.send({ type: 'update_settings', settings: { [field]: value } });
    },
    [connection],
  );

  const connectedCount = snapshot?.players.filter((player) => player.connected).length ?? 0;
  const isPreparing = snapshot?.room.status === 'generatingWords';
  const canStart =
    Boolean(snapshot?.you.isLeader) && connectedCount >= MIN_PLAYERS && !isPreparing;

  const startHint = !snapshot?.you.isLeader
    ? 'Só o líder pode começar a partida.'
    : connectedCount < MIN_PLAYERS
      ? 'É preciso ter pelo menos 2 jogadores conectados.'
      : null;

  return {
    snapshot,
    isPreparing,
    canStart,
    startHint,
    linkCopied,
    handleCopyLink,
    handleStart,
    handleLeave,
    handleFinishRoom,
    handleKick,
    handleChangeSetting,
    handleChangeMode,
    handleToggleSetting,
  };
}
