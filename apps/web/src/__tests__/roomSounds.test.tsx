import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import type { RoomConnection } from '../services/roomConnection/roomConnection.types';
import { useRoomSounds } from '../room/room.sounds';
import {
  playCorrectGuessSound,
  playRoundFinishedSound,
  playWinnersSound,
} from '../shared/audio/gameSounds';

vi.mock('../shared/audio/gameSounds', () => ({
  playCorrectGuessSound: vi.fn(),
  playRoundFinishedSound: vi.fn(),
  playWinnersSound: vi.fn(),
}));

type SoundSource = Parameters<typeof useRoomSounds>[0];

const snapshot = {} as NonNullable<RoomConnection['snapshot']>;
const historicalCorrect = {
  id: 'correct-old',
  kind: 'correct' as const,
  authorId: null,
  authorName: null,
  text: 'Alguém acertou!',
};
const historicalRound = {
  eventId: 'round-old',
} as RoomConnection['roundResult'];
const historicalWinners = {
  eventId: 'winners-old',
} as RoomConnection['gameResult'];

function source(overrides: Partial<SoundSource> = {}): SoundSource {
  return {
    snapshot: null,
    chat: [],
    roundResult: null,
    gameResult: null,
    ...overrides,
  };
}

describe('useRoomSounds', () => {
  beforeEach(() => vi.clearAllMocks());

  it('não reproduz eventos do snapshot inicial', () => {
    const { rerender } = renderHook(({ value }) => useRoomSounds(value), {
      initialProps: { value: source() },
    });

    rerender({
      value: source({
        snapshot,
        chat: [historicalCorrect],
        roundResult: historicalRound,
        gameResult: historicalWinners,
      }),
    });

    expect(playCorrectGuessSound).not.toHaveBeenCalled();
    expect(playRoundFinishedSound).not.toHaveBeenCalled();
    expect(playWinnersSound).not.toHaveBeenCalled();
  });

  it('toca cada efeito somente quando chega um novo evento oficial', () => {
    const initial = source({ snapshot });
    const { rerender } = renderHook(({ value }) => useRoomSounds(value), {
      initialProps: { value: initial },
    });
    const correct = {
      ...historicalCorrect,
      id: 'correct-new',
    };

    rerender({ value: source({ snapshot, chat: [correct] }) });
    expect(playCorrectGuessSound).toHaveBeenCalledOnce();

    rerender({
      value: source({ snapshot, chat: [correct], roundResult: historicalRound }),
    });
    expect(playRoundFinishedSound).toHaveBeenCalledOnce();

    rerender({
      value: source({
        snapshot,
        chat: [correct],
        roundResult: historicalRound,
        gameResult: historicalWinners,
      }),
    });
    expect(playWinnersSound).toHaveBeenCalledOnce();

    rerender({
      value: source({
        snapshot,
        chat: [correct],
        roundResult: historicalRound,
        gameResult: historicalWinners,
      }),
    });
    expect(playCorrectGuessSound).toHaveBeenCalledOnce();
    expect(playRoundFinishedSound).toHaveBeenCalledOnce();
    expect(playWinnersSound).toHaveBeenCalledOnce();
  });
});
