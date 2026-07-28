import { useMemo } from 'react';

import type { ScoreboardProps, ScoreboardRow } from './scoreboard.types';

const MEDAL_TONES: Record<number, ScoreboardRow['medalTone']> = {
  1: 'gold',
  2: 'silver',
  3: 'bronze',
};

export function useScoreboardModel(props: ScoreboardProps) {
  const rows = useMemo<ScoreboardRow[]>(
    () =>
      props.entries.map((entry) => ({
        ...entry,
        isYou: entry.playerId === props.currentPlayerId,
        medalTone: MEDAL_TONES[entry.position] ?? null,
      })),
    [props.entries, props.currentPlayerId],
  );

  return { rows, isEmpty: rows.length === 0 };
}
