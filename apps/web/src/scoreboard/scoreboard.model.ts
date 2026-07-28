import { useMemo } from 'react';

import type { ScoreboardProps, ScoreboardRow } from './scoreboard.types';

const MEDALS: Record<number, string> = { 1: '🥇', 2: '🥈', 3: '🥉' };

export function useScoreboardModel(props: ScoreboardProps) {
  const rows = useMemo<ScoreboardRow[]>(
    () =>
      props.entries.map((entry) => ({
        ...entry,
        isYou: entry.playerId === props.currentPlayerId,
        medal: MEDALS[entry.position] ?? null,
      })),
    [props.entries, props.currentPlayerId],
  );

  return { rows, isEmpty: rows.length === 0 };
}
