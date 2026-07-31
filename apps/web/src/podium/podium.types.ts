import type { ScoreEntry } from '../services/protocol/events';

export type PodiumProps = {
  podium: ScoreEntry[];
  winnerIds: string[];
  scoreboard: ScoreEntry[];
  currentPlayerId: string | null;
  isLeader: boolean;
  decisionEndsAt: number | null;
  serverOffsetMs: number;
  isPreparing: boolean;
  onFinishRoom: () => void;
  onContinueRoom: () => void;
};

export type PodiumStep = {
  entry: ScoreEntry;
  place: 1 | 2 | 3;
  medalTone: 'gold' | 'silver' | 'bronze';
  heightClass: string;
  /** Atraso da entrada da taça, para os degraus subirem em sequência. */
  delayMs: number;
};

export type PodiumViewProps = {
  steps: PodiumStep[];
  scoreboard: ScoreEntry[];
  winnerNames: string[];
  currentPlayerId: string | null;
  isLeader: boolean;
  isPreparing: boolean;
  decisionEndsAt: number | null;
  serverOffsetMs: number;
  onFinishRoom: () => void;
  onContinueRoom: () => void;
};
