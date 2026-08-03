import { useCallback, useEffect, useMemo, useState } from 'react';

import { useRoomConnection } from '../services/roomConnection/roomConnection.context';
import { trackEvent } from '../shared/analytics/track';

function normalized(value: string): string {
  return value
    .trim()
    .replace(/\s+/g, ' ')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLocaleLowerCase();
}

function validateDraft(words: string[]): string | null {
  const filled = words.map((word) => word.trim().replace(/\s+/g, ' ')).filter(Boolean);
  if (filled.some((word) => word.length < 2 || word.length > 60)) {
    return 'Cada palavra preenchida precisa ter entre 2 e 60 caracteres.';
  }
  const keys = filled.map(normalized);
  if (new Set(keys).size !== keys.length) {
    return 'Não repita a mesma palavra na sua lista.';
  }
  return null;
}

export function useWordSubmissionModel() {
  const connection = useRoomConnection();
  const snapshot = connection.snapshot;
  const submission = snapshot?.wordSubmission;
  const maxWords = submission?.maxWordsPerPlayer ?? 0;
  const [words, setWords] = useState<string[]>(() =>
    Array.from({ length: maxWords }, (_, index) => submission?.yourWords[index] ?? ''),
  );
  const [isSubmittingReady, setIsSubmittingReady] = useState(false);
  const [lastSent, setLastSent] = useState<string[]>(() =>
    Array.from({ length: maxWords }, (_, index) => submission?.yourWords[index] ?? ''),
  );

  useEffect(() => {
    if (!submission) return;
    setWords((current) =>
      Array.from(
        { length: submission.maxWordsPerPlayer },
        (_, index) => current[index] ?? submission.yourWords[index] ?? '',
      ),
    );
  }, [submission]);

  const currentStatus = submission?.players.find(
    (player) => player.playerId === snapshot?.you.id,
  );
  const isReady = currentStatus?.status === 'ready';
  const validationMessage = useMemo(() => validateDraft(words), [words]);
  const sanitizedWords = useMemo(
    () => words.map((word) => word.trim().replace(/\s+/g, ' ')),
    [words],
  );
  const serializedWords = JSON.stringify(sanitizedWords);
  const serializedLastSent = JSON.stringify(lastSent);

  useEffect(() => {
    if (
      !submission ||
      isReady ||
      validationMessage ||
      connection.connection !== 'open' ||
      serializedWords === serializedLastSent
    ) {
      return;
    }
    connection.send({ type: 'submit_custom_words', words: sanitizedWords });
    setLastSent(sanitizedWords);
  }, [
    connection,
    isReady,
    sanitizedWords,
    serializedLastSent,
    serializedWords,
    submission,
    validationMessage,
  ]);

  useEffect(() => {
    if (isReady) setIsSubmittingReady(false);
  }, [isReady]);

  const handleWordChange = useCallback(
    (index: number, value: string) => {
      if (isReady || isSubmittingReady) return;
      setWords((current) =>
        current.map((word, wordIndex) => (wordIndex === index ? value : word)),
      );
    },
    [isReady, isSubmittingReady],
  );

  const handleReady = useCallback(() => {
    if (
      !submission ||
      isReady ||
      isSubmittingReady ||
      validationMessage ||
      connection.connection !== 'open'
    ) {
      return;
    }
    setIsSubmittingReady(true);
    trackEvent('word_submission_ready', {
      game_mode: snapshot?.room.settings.gameMode ?? 'classic',
      word_count: sanitizedWords.length,
    });
    connection.send({ type: 'set_preparation_ready', words: sanitizedWords });
    setLastSent(sanitizedWords);
  }, [
    connection,
    isReady,
    isSubmittingReady,
    sanitizedWords,
    snapshot,
    submission,
    validationMessage,
  ]);

  return {
    snapshot,
    submission,
    words,
    isReady,
    isSaving: !isReady && !validationMessage && serializedWords !== serializedLastSent,
    isSubmittingReady,
    validationMessage,
    handleWordChange,
    handleReady,
    connection,
  };
}
