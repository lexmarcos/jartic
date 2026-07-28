import type { ScoreEntry } from '../services/protocol/events';

export type ScoreboardProps = {
  entries: ScoreEntry[];
  currentPlayerId: string | null;
  title?: string;
};

export type ScoreboardRow = ScoreEntry & {
  isYou: boolean;
  /** Tom da medalha (troféu) para o pódio; demais posições mostram o número. */
  medalTone: 'gold' | 'silver' | 'bronze' | null;
};

export type ScoreboardViewProps = {
  rows: ScoreboardRow[];
  title: string;
  isEmpty: boolean;
};
