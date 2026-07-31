import { z } from 'zod';

/**
 * Contratos do protocolo WebSocket.
 *
 * Os schemas espelham as structs do servidor (`apps/server/src/models/events.rs`).
 * Tudo que chega pela rede passa por validação antes de virar estado.
 */

export const roomStatusSchema = z.enum([
  'waiting',
  'generatingWords',
  'wordSubmission',
  'playing',
  'roundResults',
  'topicVote',
  'gameResults',
  'finished',
]);
export type RoomStatus = z.infer<typeof roomStatusSchema>;

export const roundPhaseSchema = z.enum(['choosing', 'starting', 'drawing']);
export type RoundPhase = z.infer<typeof roundPhaseSchema>;

export const drawToolSchema = z.enum([
  'pen',
  'eraser',
  'fill',
  'line',
  'rectangle',
  'rectangleFilled',
  'circle',
  'circleFilled',
  'triangle',
  'triangleFilled',
  'arrow',
  'star',
  'spray',
]);
export type DrawTool = z.infer<typeof drawToolSchema>;

export const pointSchema = z.object({ x: z.number(), y: z.number() });
export type Point = z.infer<typeof pointSchema>;

export const strokeSchema = z.object({
  strokeId: z.string(),
  color: z.string(),
  width: z.number(),
  tool: drawToolSchema,
  points: z.array(pointSchema),
});
export type Stroke = z.infer<typeof strokeSchema>;

export const chatKindSchema = z.enum(['system', 'player', 'correct', 'close', 'join', 'leave']);
export type ChatKind = z.infer<typeof chatKindSchema>;

export const chatMessageSchema = z.object({
  id: z.string(),
  kind: chatKindSchema,
  authorId: z.string().nullable(),
  authorName: z.string().nullable(),
  text: z.string(),
});
export type ChatMessage = z.infer<typeof chatMessageSchema>;

export const publicPlayerSchema = z.object({
  id: z.string(),
  nickname: z.string(),
  score: z.number(),
  roundScore: z.number(),
  connected: z.boolean(),
  isLeader: z.boolean(),
  isDrawing: z.boolean(),
  hasGuessed: z.boolean(),
});
export type PublicPlayer = z.infer<typeof publicPlayerSchema>;

export const scoreEntrySchema = z.object({
  playerId: z.string(),
  nickname: z.string(),
  score: z.number(),
  position: z.number(),
});
export type ScoreEntry = z.infer<typeof scoreEntrySchema>;

export const gameModeSchema = z.enum(['classic', 'custom', 'colors']);
export type GameMode = z.infer<typeof gameModeSchema>;

export const gameColorSchema = z.enum([
  'red',
  'orange',
  'yellow',
  'green',
  'blue',
  'purple',
  'pink',
  'brown',
  'black',
  'white',
  'gray',
]);
export type GameColor = z.infer<typeof gameColorSchema>;

export const customGameSettingsSchema = z.object({
  maxWordsPerPlayer: z.number(),
  wordSubmissionDurationSeconds: z.number(),
});
export type CustomGameSettings = z.infer<typeof customGameSettingsSchema>;

export const playerPreparationStatusSchema = z.enum(['choosingWords', 'ready', 'disconnected']);
export type PlayerPreparationStatus = z.infer<typeof playerPreparationStatusSchema>;

export const playerPreparationSchema = z.object({
  playerId: z.string(),
  nickname: z.string(),
  status: playerPreparationStatusSchema,
  wordCount: z.number(),
});
export type PlayerPreparation = z.infer<typeof playerPreparationSchema>;

export const wordSubmissionSchema = z.object({
  endsAt: z.number(),
  maxWordsPerPlayer: z.number(),
  players: z.array(playerPreparationSchema),
  yourWords: z.array(z.string()),
});
export type WordSubmission = z.infer<typeof wordSubmissionSchema>;

export const roundHitSchema = z.object({
  playerId: z.string(),
  nickname: z.string(),
  points: z.number(),
  position: z.number(),
});
export type RoundHit = z.infer<typeof roundHitSchema>;

export const topicVoteSchema = z.object({
  roundId: z.string(),
  accusedPlayerId: z.string(),
  accusedPlayerName: z.string(),
  word: z.string(),
  drawerPoints: z.number(),
  hits: z.array(roundHitSchema),
  reportCount: z.number(),
  responseCount: z.number(),
  eligibleVoterCount: z.number(),
  requiredReports: z.number(),
  respondedPlayerIds: z.array(z.string()),
  endsAt: z.number(),
});
export type TopicVote = z.infer<typeof topicVoteSchema>;

export const publicRoundSchema = z.object({
  id: z.string(),
  number: z.number(),
  drawerId: z.string(),
  drawerName: z.string(),
  phase: roundPhaseSchema,
  wordPattern: z.string().optional(),
  wordLength: z.number().optional(),
  hintCount: z.number().optional(),
  roundValue: z.number().optional(),
  choiceEndsAt: z.number().optional(),
  endsAt: z.number().optional(),
  durationSeconds: z.number(),
  correctCount: z.number(),
});
export type PublicRound = z.infer<typeof publicRoundSchema>;

export const roomSettingsSchema = z.object({
  gameMode: gameModeSchema,
  custom: customGameSettingsSchema,
  maxPlayers: z.number(),
  scoreTarget: z.number(),
  roundDurationSeconds: z.number(),
  isPublic: z.boolean(),
  allowJoinInProgress: z.boolean(),
  language: z.string(),
});
export type RoomSettings = z.infer<typeof roomSettingsSchema>;

export const publicRoomSchema = z.object({
  id: z.string(),
  code: z.string(),
  name: z.string(),
  theme: z.string(),
  status: roomStatusSchema,
  statusLabel: z.string(),
  leaderId: z.string(),
  settings: roomSettingsSchema,
  roundNumber: z.number(),
  winnerIds: z.array(z.string()),
});
export type PublicRoom = z.infer<typeof publicRoomSchema>;

export const selfViewSchema = z.object({
  id: z.string(),
  nickname: z.string(),
  isLeader: z.boolean(),
  isDrawer: z.boolean(),
  hasGuessed: z.boolean(),
});
export type SelfView = z.infer<typeof selfViewSchema>;

export const roomSnapshotSchema = z.object({
  room: publicRoomSchema,
  players: z.array(publicPlayerSchema),
  you: selfViewSchema,
  round: publicRoundSchema.nullable(),
  phaseEndsAt: z.number().nullable(),
  serverTime: z.number(),
  scoreboard: z.array(scoreEntrySchema),
  chat: z.array(chatMessageSchema),
  strokes: z.array(strokeSchema),
  generationError: z.string().nullable(),
  wordSubmission: wordSubmissionSchema.optional(),
  topicVote: topicVoteSchema.optional(),
});
export type RoomSnapshot = z.infer<typeof roomSnapshotSchema>;

export const guessOutcomeSchema = z.enum(['correct', 'close', 'wrong', 'blocked']);
export type GuessOutcome = z.infer<typeof guessOutcomeSchema>;

export const roundEndReasonSchema = z.enum(['timeUp', 'everyone', 'drawerLeft', 'scoreTarget']);
export const roomClosedReasonSchema = z.enum([
  'leaderFinished',
  'decisionTimeout',
  'empty',
  'idle',
]);

/** Campos comuns a todos os eventos vindos do servidor. */
const envelope = {
  eventId: z.string(),
  timestamp: z.number(),
  roomId: z.string().optional(),
};

export const serverEventSchema = z.discriminatedUnion('type', [
  z.object({ ...envelope, type: z.literal('room.snapshot'), snapshot: roomSnapshotSchema }),
  z.object({
    ...envelope,
    type: z.literal('room.state_changed'),
    status: roomStatusSchema,
    statusLabel: z.string(),
    phaseEndsAt: z.number().nullable(),
    serverTime: z.number(),
  }),
  z.object({
    ...envelope,
    type: z.literal('room.settings_updated'),
    settings: roomSettingsSchema,
  }),
  z.object({
    ...envelope,
    type: z.literal('player.joined'),
    player: publicPlayerSchema,
    players: z.array(publicPlayerSchema),
  }),
  z.object({
    ...envelope,
    type: z.literal('player.left'),
    playerId: z.string(),
    players: z.array(publicPlayerSchema),
  }),
  z.object({
    ...envelope,
    type: z.literal('player.updated'),
    player: publicPlayerSchema,
    players: z.array(publicPlayerSchema),
  }),
  z.object({
    ...envelope,
    type: z.literal('leader.changed'),
    leaderId: z.string(),
    players: z.array(publicPlayerSchema),
  }),
  z.object({
    ...envelope,
    type: z.literal('game.started'),
    scoreTarget: z.number(),
    serverTime: z.number(),
  }),
  z.object({
    ...envelope,
    type: z.literal('word_submission.started'),
    submission: wordSubmissionSchema,
    serverTime: z.number(),
  }),
  z.object({
    ...envelope,
    type: z.literal('word_submission.updated'),
    players: z.array(playerPreparationSchema),
    serverTime: z.number(),
  }),
  z.object({
    ...envelope,
    type: z.literal('round.started'),
    round: publicRoundSchema,
    players: z.array(publicPlayerSchema),
    serverTime: z.number(),
  }),
  z.object({
    ...envelope,
    type: z.literal('topic_vote.started'),
    vote: topicVoteSchema,
    serverTime: z.number(),
  }),
  z.object({
    ...envelope,
    type: z.literal('topic_vote.updated'),
    vote: topicVoteSchema,
    serverTime: z.number(),
  }),
  z.object({
    ...envelope,
    type: z.literal('topic_vote.finished'),
    roundId: z.string(),
    approved: z.boolean(),
    reportCount: z.number(),
    requiredReports: z.number(),
    serverTime: z.number(),
  }),
  z.object({
    ...envelope,
    type: z.literal('score.corrected'),
    roundId: z.string(),
    drawerId: z.string(),
    drawerName: z.string(),
    removedPoints: z.number(),
    penaltyPoints: z.number(),
    resultingScore: z.number(),
    scoreboard: z.array(scoreEntrySchema),
    players: z.array(publicPlayerSchema),
  }),
  z.object({
    ...envelope,
    type: z.literal('round.word_choices'),
    roundId: z.string(),
    choices: z.tuple([z.string(), z.string()]),
    choiceEndsAt: z.number(),
  }),
  z.object({
    ...envelope,
    type: z.literal('round.color_choices'),
    roundId: z.string(),
    choices: z.tuple([gameColorSchema, gameColorSchema]),
    selectionEndsAt: z.number(),
  }),
  z.object({
    ...envelope,
    type: z.literal('round.color_palette'),
    roundId: z.string(),
    selectedTargetColor: gameColorSchema,
    allowedDrawingColor: gameColorSchema,
    palette: z.tuple([z.string(), z.string(), z.string(), z.string(), z.string()]),
    autoSelected: z.boolean(),
  }),
  z.object({
    ...envelope,
    type: z.literal('round.secret_word'),
    roundId: z.string(),
    word: z.string(),
    maxHints: z.number(),
  }),
  z.object({
    ...envelope,
    type: z.literal('round.hint'),
    roundId: z.string(),
    hintNumber: z.number(),
    revealed: z.string(),
    wordLength: z.number().optional(),
    wordPattern: z.string().optional(),
    roundValue: z.number(),
  }),
  z.object({
    ...envelope,
    type: z.literal('round.skipped'),
    roundId: z.string(),
    drawerId: z.string(),
    drawerName: z.string(),
    serverTime: z.number(),
  }),
  z.object({
    ...envelope,
    type: z.literal('draw.stroke'),
    roundId: z.string(),
    strokeId: z.string(),
    color: z.string(),
    width: z.number(),
    tool: drawToolSchema,
    points: z.array(pointSchema),
  }),
  z.object({ ...envelope, type: z.literal('draw.clear'), roundId: z.string() }),
  z.object({
    ...envelope,
    type: z.literal('draw.undo'),
    roundId: z.string(),
    strokeId: z.string(),
  }),
  z.object({ ...envelope, type: z.literal('chat.message'), message: chatMessageSchema }),
  z.object({
    ...envelope,
    type: z.literal('guess.result'),
    outcome: guessOutcomeSchema,
    points: z.number(),
    text: z.string(),
  }),
  z.object({
    ...envelope,
    type: z.literal('score.updated'),
    scoreboard: z.array(scoreEntrySchema),
    players: z.array(publicPlayerSchema),
  }),
  z.object({
    ...envelope,
    type: z.literal('round.ended'),
    roundId: z.string(),
    reason: roundEndReasonSchema,
    word: z.string(),
    drawerId: z.string(),
    drawerName: z.string(),
    drawerPoints: z.number(),
    hits: z.array(roundHitSchema),
    scoreboard: z.array(scoreEntrySchema),
    nextPhaseEndsAt: z.number(),
    serverTime: z.number(),
    targetColor: gameColorSchema.optional(),
    allowedDrawingColor: gameColorSchema.optional(),
  }),
  z.object({
    ...envelope,
    type: z.literal('game.ended'),
    winnerId: z.string(),
    winnerIds: z.array(z.string()),
    podium: z.array(scoreEntrySchema),
    scoreboard: z.array(scoreEntrySchema),
    decisionEndsAt: z.number(),
    serverTime: z.number(),
  }),
  z.object({
    ...envelope,
    type: z.literal('room.closed'),
    reason: roomClosedReasonSchema,
    message: z.string(),
  }),
  z.object({ ...envelope, type: z.literal('error'), code: z.string(), message: z.string() }),
  z.object({ ...envelope, type: z.literal('pong'), serverTime: z.number() }),
]);

export type ServerEvent = z.infer<typeof serverEventSchema>;
export type ServerEventOf<T extends ServerEvent['type']> = Extract<ServerEvent, { type: T }>;

/** Tentativa segura de decodificar uma mensagem crua do socket. */
export function parseServerEvent(raw: string): ServerEvent | null {
  try {
    const result = serverEventSchema.safeParse(JSON.parse(raw));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Eventos enviados pelo cliente
// ---------------------------------------------------------------------------

export type ClientEvent =
  | { type: 'join_room' }
  | { type: 'leave_room' }
  | { type: 'start_game' }
  | { type: 'submit_guess'; text: string }
  | { type: 'choose_word'; roundId: string; choiceIndex: number }
  | { type: 'choose_target_color'; roundId: string; choiceIndex: number }
  | { type: 'request_hint'; roundId: string }
  | { type: 'submit_custom_words'; words: string[] }
  | { type: 'set_preparation_ready'; words: string[] }
  | { type: 'submit_topic_vote'; roundId: string; report: boolean }
  | { type: 'chat_message'; text: string }
  | {
      type: 'draw.stroke';
      strokeId: string;
      color: string;
      width: number;
      tool: DrawTool;
      points: Point[];
    }
  | { type: 'draw.clear' }
  | { type: 'draw.undo'; strokeId: string }
  | { type: 'kick_player'; playerId: string }
  | {
      type: 'update_settings';
      settings: Partial<{
        gameMode: GameMode;
        maxWordsPerPlayer: number;
        maxPlayers: number;
        scoreTarget: number;
        roundDurationSeconds: number;
        isPublic: boolean;
        allowJoinInProgress: boolean;
      }>;
    }
  | { type: 'continue_game'; mode: 'sameTheme' | 'newTheme'; theme?: string }
  | { type: 'finish_room' }
  | { type: 'ping' };
