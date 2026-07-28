import type { ScoreEntry } from '../services/protocol/events';

export type ScoreboardProps = {
  entries: ScoreEntry[];
  currentPlayerId: string | null;
  title?: string;
};

export type ScoreboardRow = ScoreEntry & {
  isYou: boolean;
  medal: string | null;
};

export type ScoreboardViewProps = {
  rows: ScoreboardRow[];
  title: string;
  isEmpty: boolean;
};
