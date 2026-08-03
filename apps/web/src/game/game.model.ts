import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { useRoomConnection } from '../services/roomConnection/roomConnection.context';
import { clearSession } from '../services/session';
import { trackEvent } from '../shared/analytics/track';

const CHOICE_TOTAL_SECONDS = 10;
const RESULTS_TOTAL_SECONDS = 8;

/**
 * Estado derivado da tela de jogo.
 *
 * A palavra completa só existe aqui quando o servidor a entregou por um evento
 * privado; para todos os outros a fonte é a máscara pública.
 */
export function useGameModel() {
  const connection = useRoomConnection();
  const navigate = useNavigate();

  const snapshot = connection.snapshot;
  const roomCode = snapshot?.room.code ?? connection.roomId;
  const round = snapshot?.round ?? null;
  const isDrawer = snapshot?.you.isDrawer ?? false;
  const status = snapshot?.room.status ?? 'waiting';
  const gameMode = snapshot?.room.settings.gameMode ?? 'classic';
  const isResults = status === 'roundResults';
  const isVoting = status === 'topicVote';
  const isChoosing = status === 'playing' && round?.phase === 'choosing';
  const isStarting = status === 'playing' && round?.phase === 'starting';
  const [isSubmittingColorChoice, setIsSubmittingColorChoice] = useState(false);
  const colorChoicePendingRef = useRef(false);
  useEffect(() => {
    if (round?.phase !== 'choosing' || gameMode !== 'colors') {
      colorChoicePendingRef.current = false;
      setIsSubmittingColorChoice(false);
    }
  }, [gameMode, round?.id, round?.phase]);
  useEffect(() => {
    if (!connection.lastError) return;
    colorChoicePendingRef.current = false;
    setIsSubmittingColorChoice(false);
  }, [connection.lastError]);

  const canGuess =
    status === 'playing' &&
    round?.phase === 'drawing' &&
    !isDrawer &&
    !(snapshot?.you.hasGuessed ?? false);

  const handleSendMessage = useCallback(
    (text: string) => {
      // O mesmo campo decide palpite ou mensagem de chat: só o palpite vai
      // para o analytics, e nunca com o texto — só o tamanho.
      if (canGuess) {
        trackEvent('submit_guess', {
          room_code: roomCode,
          round_number: round?.number ?? 0,
          text_length: text.length,
        });
        connection.send({ type: 'submit_guess', text });
      } else {
        connection.send({ type: 'chat_message', text });
      }
    },
    [canGuess, connection, roomCode, round?.number],
  );

  const handleKick = useCallback(
    (playerId: string) => connection.send({ type: 'kick_player', playerId }),
    [connection],
  );

  const handleChooseWord = useCallback(
    (choiceIndex: number) => {
      if (!round || round.phase !== 'choosing') return;
      trackEvent('choose_word', {
        room_code: roomCode,
        round_number: round.number,
        choice_index: choiceIndex,
      });
      connection.send({ type: 'choose_word', roundId: round.id, choiceIndex });
    },
    [connection, roomCode, round],
  );

  const handleChooseTargetColor = useCallback(
    (choiceIndex: number) => {
      if (
        !round ||
        round.phase !== 'choosing' ||
        gameMode !== 'colors' ||
        colorChoicePendingRef.current ||
        connection.connection !== 'open'
      ) {
        return;
      }
      colorChoicePendingRef.current = true;
      setIsSubmittingColorChoice(true);
      trackEvent('choose_target_color', {
        room_code: roomCode,
        round_number: round.number,
        choice_index: choiceIndex,
      });
      connection.send({
        type: 'choose_target_color',
        roundId: round.id,
        choiceIndex,
      });
    },
    [connection, gameMode, roomCode, round],
  );

  const handleRequestHint = useCallback(() => {
    if (!round || round.phase !== 'drawing') return;
    trackEvent('request_hint', {
      room_code: roomCode,
      round_number: round.number,
      hints_used: round.hintCount ?? 0,
      max_hints: connection.maxHints,
    });
    connection.send({ type: 'request_hint', roundId: round.id });
  }, [connection, roomCode, round]);

  const handleLeave = useCallback(() => {
    trackEvent('leave_room', { room_code: roomCode, screen: 'game' });
    connection.send({ type: 'leave_room' });
    clearSession(connection.roomId);
    navigate('/', { replace: true });
  }, [connection, navigate, roomCode]);

  const topicVote = snapshot?.topicVote ?? null;
  const hasRespondedToVote = Boolean(
    topicVote?.respondedPlayerIds.includes(snapshot?.you.id ?? ''),
  );
  const [isSubmittingVote, setIsSubmittingVote] = useState(false);
  useEffect(() => {
    if (hasRespondedToVote || !topicVote) setIsSubmittingVote(false);
  }, [hasRespondedToVote, topicVote]);

  const handleSubmitTopicVote = useCallback(() => {
    if (!topicVote || hasRespondedToVote || isSubmittingVote) return;
    setIsSubmittingVote(true);
    connection.send({ type: 'submit_topic_vote', roundId: topicVote.roundId, report: true });
  }, [connection, hasRespondedToVote, isSubmittingVote, topicVote]);

  const timer = (() => {
    if (isResults || isVoting) {
      return {
        endsAt: topicVote?.endsAt ?? snapshot?.phaseEndsAt ?? null,
        total: RESULTS_TOTAL_SECONDS,
        label: isVoting ? 'Votação termina em' : 'Próxima rodada em',
      };
    }
    if (round?.phase === 'choosing') {
      return {
        endsAt: round.choiceEndsAt ?? null,
        total: CHOICE_TOTAL_SECONDS,
        label: 'Escolhendo',
      };
    }
    if (round?.phase === 'starting') {
      return {
        endsAt: round.choiceEndsAt ?? null,
        total: CHOICE_TOTAL_SECONDS,
        label: 'Rodada começa em',
      };
    }
    if (round) {
      return {
        endsAt: round.endsAt ?? null,
        total: round.durationSeconds,
        label: 'Tempo restante',
      };
    }
    return { endsAt: null, total: 0, label: '' };
  })();

  const wordDisplay = isDrawer && connection.secretWord ? connection.secretWord : '';

  const hintDisplay =
    round?.wordPattern ??
    (round?.wordLength !== undefined ? `${round.wordLength} letras` : null);
  const hintsUsed = round?.hintCount ?? 0;
  const canRequestHint =
    isDrawer &&
    round?.phase === 'drawing' &&
    round.correctCount === 0 &&
    connection.maxHints > 0 &&
    hintsUsed < connection.maxHints;

  return {
    snapshot,
    round,
    isDrawer,
    canGuess,
    isResults,
    isVoting,
    isChoosing,
    isStarting,
    wordDisplay,
    hintDisplay,
    wordChoices:
      gameMode !== 'colors' && isDrawer && connection.wordChoices?.roundId === round?.id
        ? (connection.wordChoices?.choices ?? null)
        : null,
    colorChoices:
      gameMode === 'colors' && isDrawer && connection.colorChoices?.roundId === round?.id
        ? (connection.colorChoices?.choices ?? null)
        : null,
    colorRound:
      gameMode === 'colors' && isDrawer && connection.colorPalette?.roundId === round?.id
        ? connection.colorPalette
        : null,
    isSubmittingColorChoice,
    gameMode,
    canRequestHint,
    hintsUsed,
    maxHints: connection.maxHints,
    timer,
    connection,
    handleSendMessage,
    handleKick,
    handleChooseWord,
    handleChooseTargetColor,
    handleRequestHint,
    topicVote,
    hasRespondedToVote,
    isSubmittingVote,
    handleSubmitTopicVote,
    handleLeave,
  };
}
