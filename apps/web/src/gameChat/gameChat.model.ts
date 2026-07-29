import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { chatInputSchema } from './gameChat.schema';
import type { ChatRow, GameChatProps } from './gameChat.types';

/**
 * Palpite errado não gera aviso: a mensagem já aparece no chat como qualquer
 * outra. Só destacamos o que o jogador não veria de outro jeito.
 */
const FEEDBACK_BY_OUTCOME = {
  correct: { tone: 'good' as const, text: 'Você acertou!' },
  close: { tone: 'warn' as const, text: 'Quase! Você está muito perto.' },
  wrong: null,
  blocked: { tone: 'bad' as const, text: 'Sem entregar a resposta, hein!' },
};

/** Estado do chat: rascunho, envio e rolagem automática. */
export function useGameChatModel(props: GameChatProps) {
  const [draft, setDraft] = useState('');
  const listRef = useRef<HTMLUListElement>(null);
  const recordsRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    for (const list of [listRef.current, recordsRef.current]) {
      if (list) {
        list.scrollTop = list.scrollHeight;
      }
    }
  }, [props.messages.length]);

  const rows = useMemo<ChatRow[]>(
    () =>
      props.messages.map((message) => ({
        ...message,
        isOwn: message.authorId !== null && message.authorId === props.currentPlayerId,
      })),
    [props.messages, props.currentPlayerId],
  );

  /* Coluna "Palpites": conversa e tentativas. Coluna "Registros": entradas,
   * saídas e avisos do sistema — separados como no Gartic. */
  const guessRows = useMemo(
    () =>
      rows.filter(
        (row) => row.kind === 'player' || row.kind === 'correct' || row.kind === 'close',
      ),
    [rows],
  );
  const recordRows = useMemo(
    () =>
      rows.filter(
        (row) => row.kind === 'system' || row.kind === 'join' || row.kind === 'leave',
      ),
    [rows],
  );

  const handleSubmit = useCallback(() => {
    const result = chatInputSchema.safeParse(draft);
    if (!result.success) return;
    props.onSend(result.data);
    setDraft('');
  }, [draft, props]);

  const placeholder = props.isDrawer
    ? 'Você está desenhando — nada de entregar a palavra!'
    : props.hasGuessed
      ? 'Você já acertou. Converse à vontade.'
      : props.canGuess
        ? 'Digite seu palpite...'
        : 'Mande uma mensagem...';

  const feedback = props.guessFeedback
    ? FEEDBACK_BY_OUTCOME[props.guessFeedback.outcome]
    : null;

  const feedbackWithPoints =
    feedback && props.guessFeedback?.outcome === 'correct' && props.guessFeedback.points > 0
      ? { ...feedback, text: `Você acertou! +${props.guessFeedback.points} pontos` }
      : feedback;

  return {
    guessRows,
    recordRows,
    draft,
    placeholder,
    feedback: feedbackWithPoints,
    listRef,
    recordsRef,
    setDraft,
    handleSubmit,
  };
}
