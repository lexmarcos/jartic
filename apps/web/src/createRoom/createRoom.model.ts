import { useCallback, useMemo, useState } from 'react';
import { useMutation } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';

import { createRoom } from '../services/api/rooms';
import { ApiError } from '../services/http/client';
import { loadNickname, saveNickname, saveSession } from '../services/session';
import { trackEvent } from '../shared/analytics/track';
import {
  createRoomSchema,
  defaultCreateRoomForm,
  roomNameFor,
  type CreateRoomErrors,
  type CreateRoomFormInput,
} from './createRoom.schema';

export const THEME_SUGGESTIONS = [
  'Bosses de Dark Souls 2',
  'Personagens de desenhos dos anos 90',
  'Animais brasileiros',
  'Filmes de terror',
  'Jogadores históricos do Flamengo',
  'Objetos encontrados em uma cozinha',
];

/** Regras do formulário de criação de sala. */
export function useCreateRoomModel() {
  const navigate = useNavigate();

  const [form, setForm] = useState<CreateRoomFormInput>(() => ({
    ...defaultCreateRoomForm,
    nickname: loadNickname(),
  }));
  const [errors, setErrors] = useState<CreateRoomErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);

  const mutation = useMutation({
    mutationFn: createRoom,
    onSuccess: (session) => {
      saveSession(session);
      saveNickname(session.nickname);
      navigate(`/room/${session.roomId}`);
    },
    onError: (error: unknown) => {
      setSubmitError(
        error instanceof ApiError ? error.message : 'Não foi possível criar a sala.',
      );
    },
  });

  const handleFieldChange = useCallback(
    <K extends keyof CreateRoomFormInput>(field: K, value: CreateRoomFormInput[K]) => {
      setForm((current) => ({ ...current, [field]: value }));
      setErrors((current) => ({ ...current, [field]: undefined }));
      setSubmitError(null);
    },
    [],
  );

  const handlePickSuggestion = useCallback(
    (theme: string) => handleFieldChange('theme', theme),
    [handleFieldChange],
  );

  const handleSubmit = useCallback(() => {
    const result = createRoomSchema.safeParse(form);

    if (!result.success) {
      const fieldErrors: CreateRoomErrors = {};
      for (const issue of result.error.issues) {
        const field = issue.path[0] as keyof CreateRoomFormInput | undefined;
        if (field && !fieldErrors[field]) {
          fieldErrors[field] = issue.message;
        }
      }
      setErrors(fieldErrors);
      return;
    }

    setErrors({});
    trackEvent('create_room', {
      theme: result.data.theme,
      game_mode: result.data.gameMode,
      max_players: result.data.maxPlayers,
      score_target: result.data.scoreTarget,
      max_words_per_player: result.data.maxWordsPerPlayer,
      round_duration_seconds: result.data.roundDurationSeconds,
      is_public: result.data.isPublic,
      allow_join_in_progress: result.data.allowJoinInProgress,
      language: result.data.language,
    });
    mutation.mutate({ ...result.data, roomName: roomNameFor(result.data.nickname) });
  }, [form, mutation]);

  const handleCancel = useCallback(() => navigate('/'), [navigate]);

  /** O nome da sala vem do apelido; mostrar o resultado evita surpresa na lista. */
  const roomNamePreview = useMemo(() => {
    const trimmed = form.nickname.trim();
    return trimmed ? roomNameFor(trimmed) : null;
  }, [form.nickname]);

  return {
    form,
    errors,
    submitError,
    isSubmitting: mutation.isPending,
    themeSuggestions: THEME_SUGGESTIONS,
    roomNamePreview,
    handleFieldChange,
    handlePickSuggestion,
    handleSubmit,
    handleCancel,
  };
}
