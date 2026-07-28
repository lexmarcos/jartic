import { useCallback } from 'react';
import { useNavigate } from 'react-router-dom';

import { useRoomConnection } from '../services/roomConnection/roomConnection.context';
import { clearSession } from '../services/session';

const PREP_TOTAL_SECONDS = 4;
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
    if (round?.phase === 'preparing') {
      return { endsAt: round.prepEndsAt, total: PREP_TOTAL_SECONDS, label: 'Preparando' };
    }
    if (round) {
      return { endsAt: round.endsAt, total: round.durationSeconds, label: 'Tempo restante' };
    }
    return { endsAt: null, total: 0, label: '' };
  })();

  const wordDisplay =
    isDrawer && connection.secretWord ? connection.secretWord : (round?.wordPattern ?? '');

  const wordHelp = isDrawer
    ? 'Desenhe isto — sem escrever, sem falar!'
    : round
      ? `${round.wordLength} letras`
      : '';

  return {
    snapshot,
    round,
    isDrawer,
    canGuess,
    isResults,
    wordDisplay,
    wordHelp,
    timer,
    connection,
    handleSendMessage,
    handleKick,
    handleLeave,
  };
}
