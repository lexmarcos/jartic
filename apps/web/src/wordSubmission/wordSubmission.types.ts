import type { PlayerPreparation } from '../services/protocol/events';

export type WordSubmissionViewProps = {
  theme: string;
  words: string[];
  maxWords: number;
  players: PlayerPreparation[];
  currentPlayerId: string;
  endsAt: number;
  serverOffsetMs: number;
  isReady: boolean;
  isSaving: boolean;
  isSubmittingReady: boolean;
  connectionOpen: boolean;
  validationMessage: string | null;
  onWordChange: (index: number, value: string) => void;
  onReady: () => void;
};
