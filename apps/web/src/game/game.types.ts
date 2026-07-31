import type {
  ChatMessage,
  ClientEvent,
  GameColor,
  GameMode,
  GuessOutcome,
  PublicPlayer,
  PublicRound,
  ServerEventOf,
  TopicVote,
} from '../services/protocol/events';
import type { DrawingListener } from '../services/roomConnection/roomConnection.types';

export type GameViewProps = {
  roomName: string;
  theme: string;
  roundNumber: number;
  scoreTarget: number;
  round: PublicRound | null;
  isDrawer: boolean;
  /** Palavra completa para o desenhista, máscara para os demais. */
  wordDisplay: string;
  hintDisplay: string | null;
  wordChoices: readonly [string, string] | null;
  colorChoices: readonly [GameColor, GameColor] | null;
  colorRound: ServerEventOf<'round.color_palette'> | null;
  isSubmittingColorChoice: boolean;
  gameMode: GameMode;
  canRequestHint: boolean;
  hintsUsed: number;
  maxHints: number;
  timerEndsAt: number | null;
  timerTotalSeconds: number;
  serverOffsetMs: number;
  players: PublicPlayer[];
  currentPlayerId: string;
  isLeader: boolean;
  canGuess: boolean;
  hasGuessed: boolean;
  messages: ChatMessage[];
  guessFeedback: { outcome: GuessOutcome; points: number; at: number } | null;
  roundResult: ServerEventOf<'round.ended'> | null;
  topicVote: TopicVote | null;
  hasRespondedToVote: boolean;
  isSubmittingVote: boolean;
  musicMuted: boolean;
  chatDisabled: boolean;
  send: (event: ClientEvent) => void;
  subscribeToDrawing: (listener: DrawingListener) => () => void;
  onSendMessage: (text: string) => void;
  onChooseWord: (choiceIndex: number) => void;
  onChooseTargetColor: (choiceIndex: number) => void;
  onRequestHint: () => void;
  onSubmitTopicVote: () => void;
  onToggleMusic: () => void;
  onKick: (playerId: string) => void;
  onLeave: () => void;
};
