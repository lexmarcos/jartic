import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';

import { useRoomConnection } from '../services/roomConnection/roomConnection.context';
import { clearSession } from '../services/session';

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
  const round = snapshot?.round ?? null;
  const isDrawer = snapshot?.you.isDrawer ?? false;
  const status = snapshot?.room.status ?? 'waiting';
  const isResults = status === 'roundResults';
  const isChoosing = status === 'playing' && round?.phase === 'choosing';

  const canGuess =
    status === 'playing' &&
    round?.phase === 'drawing' &&
    !isDrawer &&
    !(snapshot?.you.hasGuessed ?? false);

  const handleSendMessage = useCallback(
    (text: string) => {
      connection.send(
        canGuess ? { type: 'submit_guess', text } : { type: 'chat_message', text },
      );
    },
    [connection, canGuess],
  );

  const handleKick = useCallback(
    (playerId: string) => connection.send({ type: 'kick_player', playerId }),
    [connection],
  );

  const handleChooseWord = useCallback(
    (choiceIndex: number) => {
      if (!round || round.phase !== 'choosing') return;
      connection.send({ type: 'choose_word', roundId: round.id, choiceIndex });
    },
    [connection, round],
  );

  const handleRequestHint = useCallback(() => {
    if (!round || round.phase !== 'drawing') return;
    connection.send({ type: 'request_hint', roundId: round.id });
  }, [connection, round]);

  const handleLeave = useCallback(() => {
    connection.send({ type: 'leave_room' });
    clearSession(connection.roomId);
    navigate('/', { replace: true });
  }, [connection, navigate]);

  const timer = (() => {
    if (isResults) {
      return {
        endsAt: snapshot?.phaseEndsAt ?? null,
        total: RESULTS_TOTAL_SECONDS,
        label: 'Próxima rodada em',
      };
    }
    if (round?.phase === 'choosing') {
      return {
        endsAt: round.choiceEndsAt ?? null,
        total: CHOICE_TOTAL_SECONDS,
        label: 'Escolhendo',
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
    isChoosing,
    wordDisplay,
    hintDisplay,
    wordChoices:
      isDrawer && connection.wordChoices?.roundId === round?.id
        ? (connection.wordChoices?.choices ?? null)
        : null,
    canRequestHint,
    hintsUsed,
    maxHints: connection.maxHints,
    timer,
    connection,
    handleSendMessage,
    handleKick,
    handleChooseWord,
    handleRequestHint,
    handleLeave,
  };
}
