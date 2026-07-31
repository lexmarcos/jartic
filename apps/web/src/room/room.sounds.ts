import { useEffect, useRef } from 'react';

import {
  playCorrectGuessSound,
  playRoundFinishedSound,
  playWinnersSound,
} from '../shared/audio/gameSounds';
import type { RoomConnection } from '../services/roomConnection/roomConnection.types';

type SoundSource = Pick<
  RoomConnection,
  'snapshot' | 'chat' | 'roundResult' | 'gameResult'
>;

function latestCorrectMessageId(chat: RoomConnection['chat']): string | null {
  for (let index = chat.length - 1; index >= 0; index -= 1) {
    if (chat[index].kind === 'correct') return chat[index].id;
  }
  return null;
}

/**
 * Reage somente a eventos que chegaram depois do primeiro snapshot.
 *
 * Assim uma reconexão no intervalo ou um refresh no pódio não reproduzem
 * efeitos antigos. O id oficial de cada evento também impede duplicações.
 */
export function useRoomSounds(source: SoundSource) {
  const initialized = useRef(false);
  const lastCorrectId = latestCorrectMessageId(source.chat);
  const roundFinishedId = source.roundResult?.eventId ?? null;
  const winnersId = source.gameResult?.eventId ?? null;
  const previous = useRef({
    lastCorrectId: null as string | null,
    roundFinishedId: null as string | null,
    winnersId: null as string | null,
  });

  useEffect(() => {
    if (!source.snapshot) return;

    if (!initialized.current) {
      initialized.current = true;
      previous.current = { lastCorrectId, roundFinishedId, winnersId };
      return;
    }

    const correctChanged =
      lastCorrectId !== null && lastCorrectId !== previous.current.lastCorrectId;
    const roundFinishedChanged =
      roundFinishedId !== null &&
      roundFinishedId !== previous.current.roundFinishedId;
    const winnersChanged =
      winnersId !== null && winnersId !== previous.current.winnersId;

    previous.current = { lastCorrectId, roundFinishedId, winnersId };

    if (correctChanged) playCorrectGuessSound();
    if (roundFinishedChanged) playRoundFinishedSound();
    if (winnersChanged) playWinnersSound();
  }, [lastCorrectId, roundFinishedId, source.snapshot, winnersId]);
}
