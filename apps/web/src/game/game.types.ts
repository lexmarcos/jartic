import type {
  ChatMessage,
  ClientEvent,
  GuessOutcome,
  PublicPlayer,
  PublicRound,
  ScoreEntry,
  ServerEventOf,
} from '../services/protocol/events';
import type { DrawingListener } from '../services/roomConnection/roomConnection.types';

export type GameViewProps = {
  roomName: string;
  theme: string;
  roundNumber: number;
  totalRounds: number;
  round: PublicRound | null;
  isDrawer: boolean;
  /** Palavra completa para o desenhista, máscara para os demais. */
  wordDisplay: string;
  wordHelp: string;
  timerEndsAt: number | null;
  timerTotalSeconds: number;
  timerLabel: string;
  serverOffsetMs: number;
  players: PublicPlayer[];
  scoreboard: ScoreEntry[];
  currentPlayerId: string;
  isLeader: boolean;
  canGuess: boolean;
  hasGuessed: boolean;
  messages: ChatMessage[];
  guessFeedback: { outcome: GuessOutcome; points: number; at: number } | null;
  roundResult: ServerEventOf<'round.ended'> | null;
  chatDisabled: boolean;
  send: (event: ClientEvent) => void;
  subscribeToDrawing: (listener: DrawingListener) => () => void;
  onSendMessage: (text: string) => void;
  onKick: (playerId: string) => void;
  onLeave: () => void;
};
