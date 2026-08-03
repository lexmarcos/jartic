import { useCallback, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';

import { getRoom, joinRoom } from '../services/api/rooms';
import { ApiError } from '../services/http/client';
import { useRoomConnection } from '../services/roomConnection/roomConnection.context';
import {
  loadNickname,
  loadSession,
  saveSession,
  type StoredSession,
} from '../services/session';
import { trackEvent } from '../shared/analytics/track';
import { nicknameSchema } from './room.schema';
import type { RoomStage } from './room.types';

/**
 * Resolve a identidade temporária do jogador para esta sala.
 *
 * Quem chega por um link compartilhado ainda não tem sessão: mostramos um
 * formulário de entrada em vez de mandar a pessoa de volta para a home.
 */
export function useRoomSessionModel() {
  const params = useParams<{ roomId: string }>();
  const navigate = useNavigate();
  const roomId = (params.roomId ?? '').toUpperCase();

  const [session, setSession] = useState<StoredSession | null>(() =>
    roomId ? loadSession(roomId) : null,
  );
  const [nickname, setNickname] = useState(() => loadNickname());
  const [error, setError] = useState<string | null>(null);

  const roomQuery = useQuery({
    queryKey: ['room', roomId],
    queryFn: () => getRoom(roomId),
    enabled: Boolean(roomId) && !session,
    retry: false,
  });

  const joinMutation = useMutation({
    mutationFn: async () => {
      const parsed = nicknameSchema.safeParse(nickname);
      if (!parsed.success) {
        throw new ApiError('invalid_nickname', parsed.error.issues[0].message);
      }
      return joinRoom(roomId, parsed.data);
    },
    onSuccess: (result) => {
      saveSession(result);
      setSession(result);
      setError(null);
    },
    onError: (cause: unknown) => {
      setError(cause instanceof ApiError ? cause.message : 'Não foi possível entrar na sala.');
    },
  });

  const handleNicknameChange = useCallback((value: string) => {
    setNickname(value);
    setError(null);
  }, []);

  const handleJoin = useCallback(() => joinMutation.mutate(), [joinMutation]);
  const handleGoHome = useCallback(() => navigate('/', { replace: true }), [navigate]);

  const loadError =
    roomQuery.isError && roomQuery.error instanceof ApiError
      ? roomQuery.error.message
      : roomQuery.isError
        ? 'Não foi possível carregar a sala.'
        : null;

  return {
    roomId,
    session,
    nickname,
    error,
    loadError,
    room: roomQuery.data ?? null,
    isLoading: roomQuery.isPending && !session,
    isJoining: joinMutation.isPending,
    handleNicknameChange,
    handleJoin,
    handleGoHome,
  };
}

/** Decide qual tela da sala mostrar a partir do estado oficial. */
export function useRoomStageModel() {
  const connection = useRoomConnection();
  const [continueModalOpen, setContinueModalOpen] = useState(false);

  const status = connection.snapshot?.room.status ?? null;

  const stage: RoomStage = (() => {
    if (connection.closed) return 'closed';
    if (!connection.snapshot) return 'loading';

    switch (status) {
      case 'wordSubmission':
        return 'wordSubmission';
      case 'playing':
      case 'roundResults':
      case 'topicVote':
        return 'game';
      case 'gameResults':
        return 'podium';
      case 'generatingWords':
        // Se a partida acabou de terminar, seguimos no pódio com o aviso de
        // "preparando" em vez de jogar todo mundo de volta ao lobby.
        return connection.gameResult ? 'podium' : 'lobby';
      case 'finished':
        return 'closed';
      default:
        return 'lobby';
    }
  })();

  const handleOpenContinueModal = useCallback(() => setContinueModalOpen(true), []);
  const handleCloseContinueModal = useCallback(() => setContinueModalOpen(false), []);

  const handleConfirmContinue = useCallback(
    (mode: 'sameTheme' | 'newTheme', theme?: string) => {
      trackEvent('continue_game', {
        mode: mode === 'sameTheme' ? 'same_theme' : 'new_theme',
        theme: mode === 'newTheme' ? theme : undefined,
      });
      connection.send({ type: 'continue_game', mode, theme });
      setContinueModalOpen(false);
    },
    [connection],
  );

  const handleFinishRoom = useCallback(() => {
    const confirmed = window.confirm(
      'Finalizar a sala agora? Todos serão desconectados e nada será salvo.',
    );
    if (confirmed) {
      trackEvent('finish_room', {
        room_code: connection.snapshot?.room.code ?? connection.roomId,
        screen: 'podium',
      });
      connection.send({ type: 'finish_room' });
    }
  }, [connection]);

  return {
    connection,
    stage,
    isPreparing: status === 'generatingWords',
    continueModalOpen,
    handleOpenContinueModal,
    handleCloseContinueModal,
    handleConfirmContinue,
    handleFinishRoom,
  };
}
