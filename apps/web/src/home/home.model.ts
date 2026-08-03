import { useCallback, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { joinRoom, listRooms } from '../services/api/rooms';
import { ApiError } from '../services/http/client';
import { loadNickname, saveNickname, saveSession } from '../services/session';
import { trackEvent } from '../shared/analytics/track';
import { nicknameSchema } from './home.schema';

const REFRESH_INTERVAL_MS = 4000;

/**
 * Regras da tela inicial: apelido, listagem de salas com polling leve e
 * entrada em uma sala existente.
 */
export function useHomeModel() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [nickname, setNickname] = useState(() => loadNickname());
  const [nicknameError, setNicknameError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const roomsQuery = useQuery({
    queryKey: ['rooms'],
    queryFn: listRooms,
    refetchInterval: REFRESH_INTERVAL_MS,
    refetchOnWindowFocus: true,
  });

  const validateNickname = useCallback(() => {
    const result = nicknameSchema.safeParse(nickname);
    if (!result.success) {
      setNicknameError(result.error.issues[0]?.message ?? 'Apelido inválido.');
      return null;
    }
    setNicknameError(null);
    return result.data;
  }, [nickname]);

  const joinMutation = useMutation({
    mutationFn: async (roomId: string) => {
      const validNickname = validateNickname();
      if (!validNickname)
        throw new ApiError('invalid_nickname', 'Escolha um apelido primeiro.');
      const session = await joinRoom(roomId, validNickname);
      return session;
    },
    onSuccess: (session) => {
      saveSession(session);
      saveNickname(session.nickname);
      navigate(`/room/${session.roomId}`);
    },
    onError: (error: unknown) => {
      setActionError(
        error instanceof ApiError ? error.message : 'Não foi possível entrar na sala.',
      );
      void queryClient.invalidateQueries({ queryKey: ['rooms'] });
    },
  });

  const handleNicknameChange = useCallback((value: string) => {
    setNickname(value);
    setNicknameError(null);
    setActionError(null);
  }, []);

  const handleCreateRoom = useCallback(() => {
    const validNickname = validateNickname();
    if (!validNickname) return;
    saveNickname(validNickname);
    trackEvent('create_flow_started', {});
    navigate('/create');
  }, [navigate, validateNickname]);

  const handleJoinRoom = useCallback(
    (roomId: string) => {
      setActionError(null);
      // A lista pode estar desatualizada: sem a sala achada, só o id vai ao ar.
      const room = roomsQuery.data?.find((item) => item.id === roomId);
      trackEvent('join_room', {
        room_id: roomId,
        room_code: room?.code,
        theme: room?.theme ?? null,
        player_count: room?.playerCount,
        max_players: room?.maxPlayers,
        game_mode: room?.gameMode,
        allow_join_in_progress: room?.allowJoinInProgress,
      });
      joinMutation.mutate(roomId);
    },
    [joinMutation, roomsQuery.data],
  );

  const handleRefresh = useCallback(() => {
    void roomsQuery.refetch();
  }, [roomsQuery]);

  const loadError = useMemo(() => {
    if (!roomsQuery.isError) return null;
    return roomsQuery.error instanceof ApiError
      ? roomsQuery.error.message
      : 'Não foi possível carregar as salas.';
  }, [roomsQuery.isError, roomsQuery.error]);

  return {
    nickname,
    nicknameError,
    actionError,
    rooms: roomsQuery.data ?? [],
    isLoading: roomsQuery.isPending,
    loadError,
    joiningRoomId: joinMutation.isPending ? (joinMutation.variables ?? null) : null,
    handleNicknameChange,
    handleCreateRoom,
    handleJoinRoom,
    handleRefresh,
  };
}
