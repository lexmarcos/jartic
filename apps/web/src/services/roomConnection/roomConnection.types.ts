import type {
  ChatMessage,
  ClientEvent,
  GuessOutcome,
  RoomSnapshot,
  ServerEvent,
  ServerEventOf,
} from '../protocol/events';

/**
 * `failed` é o fim das tentativas automáticas: a sala pode ter acabado, a
 * sessão pode ter expirado ou a rede simplesmente não voltou. A partir daí
 * quem decide tentar de novo é o jogador.
 */
export type ConnectionStatus = 'connecting' | 'open' | 'reconnecting' | 'closed' | 'failed';

export type GuessFeedback = {
  outcome: GuessOutcome;
  points: number;
  at: number;
};

/** Estado derivado exclusivamente dos eventos oficiais do servidor. */
export type RoomState = {
  connection: ConnectionStatus;
  snapshot: RoomSnapshot | null;
  chat: ChatMessage[];
  secretWord: string | null;
  maxHints: number;
  wordChoices: ServerEventOf<'round.word_choices'> | null;
  colorChoices: ServerEventOf<'round.color_choices'> | null;
  colorPalette: ServerEventOf<'round.color_palette'> | null;
  notice: string | null;
  guessFeedback: GuessFeedback | null;
  roundResult: ServerEventOf<'round.ended'> | null;
  gameResult: ServerEventOf<'game.ended'> | null;
  topicVoteResult: ServerEventOf<'topic_vote.finished'> | null;
  closed: ServerEventOf<'room.closed'> | null;
  lastError: string | null;
  /** `serverTime - Date.now()` no momento do último evento com relógio. */
  serverOffsetMs: number;
  processedEventIds: string[];
};

export type RoomAction =
  | { type: 'connection'; status: ConnectionStatus }
  | { type: 'server-event'; event: ServerEvent }
  | { type: 'dismiss-error' }
  | { type: 'dismiss-notice' };

/** Eventos de desenho entregues fora do reducer, direto ao canvas. */
export type DrawingEvent =
  | ServerEventOf<'draw.stroke'>
  | ServerEventOf<'draw.clear'>
  | ServerEventOf<'draw.undo'>
  | { type: 'draw.reset'; strokes: RoomSnapshot['strokes'] };

export type DrawingListener = (event: DrawingEvent) => void;

export type RoomConnection = RoomState & {
  roomId: string;
  send: (event: ClientEvent) => void;
  subscribeToDrawing: (listener: DrawingListener) => () => void;
  dismissError: () => void;
  dismissNotice: () => void;
  /** Recomeça as tentativas depois de `failed`. */
  retry: () => void;
};
