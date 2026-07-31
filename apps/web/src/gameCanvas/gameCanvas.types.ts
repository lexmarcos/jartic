import type { RefObject } from 'react';

import type {
  ClientEvent,
  DrawTool,
  GameColor,
  GameMode,
  RoundPhase,
  ServerEventOf,
  Stroke,
  TopicVote,
} from '../services/protocol/events';
import type { DrawingListener } from '../services/roomConnection/roomConnection.types';

export type GameCanvasProps = {
  /** Somente o desenhista da rodada consegue riscar a tela. */
  canDraw: boolean;
  isDrawer: boolean;
  roundPhase: RoundPhase | null;
  drawerName: string | null;
  drawerWord: string | null;
  gameMode: GameMode;
  hintDisplay: string | null;
  wordChoices: readonly [string, string] | null;
  colorChoices: readonly [GameColor, GameColor] | null;
  colorRound: ServerEventOf<'round.color_palette'> | null;
  isSubmittingColorChoice: boolean;
  canRequestHint: boolean;
  hintsUsed: number;
  maxHints: number;
  roundResult: ServerEventOf<'round.ended'> | null;
  topicVote: TopicVote | null;
  hasRespondedToVote: boolean;
  isSubmittingVote: boolean;
  timerEndsAt: number | null;
  timerTotalSeconds: number;
  serverOffsetMs: number;
  send: (event: ClientEvent) => void;
  subscribeToDrawing: (listener: DrawingListener) => () => void;
  onChooseWord: (choiceIndex: number) => void;
  onChooseTargetColor: (choiceIndex: number) => void;
  onRequestHint: () => void;
  onSubmitTopicVote: () => void;
};

/**
 * O conta-gotas é só um modo da interface: ele lê um pixel do quadro e devolve
 * a cor ao seletor, sem nunca virar um traço no protocolo.
 */
export type CanvasTool = DrawTool | 'eyedropper';

/**
 * A grade sai em duas colunas, como a do Gartic. A ordem importa: cada linha
 * junta o par contorno/preenchido ou duas ferramentas da mesma família.
 */
export const DRAW_TOOLS = [
  { value: 'pen', label: 'Lápis' },
  { value: 'eraser', label: 'Borracha' },
  { value: 'line', label: 'Linha' },
  { value: 'arrow', label: 'Seta' },
  { value: 'rectangle', label: 'Retângulo' },
  { value: 'rectangleFilled', label: 'Retângulo preenchido' },
  { value: 'circle', label: 'Círculo' },
  { value: 'circleFilled', label: 'Círculo preenchido' },
  { value: 'triangle', label: 'Triângulo' },
  { value: 'triangleFilled', label: 'Triângulo preenchido' },
  { value: 'star', label: 'Estrela' },
  { value: 'spray', label: 'Spray' },
  { value: 'fill', label: 'Lata de tinta' },
  { value: 'eyedropper', label: 'Conta-gotas' },
] as const satisfies readonly { value: CanvasTool; label: string }[];

/** Sete linhas de quatro, na mesma pegada da paleta do Gartic. */
export const PALETTE = [
  '#000000',
  '#4d4d4d',
  '#9b9b9b',
  '#ffffff',
  '#6e2b0c',
  '#a4522d',
  '#d98d54',
  '#ffd9b3',
  '#7a0f0a',
  '#e63329',
  '#ff7a18',
  '#ffb27a',
  '#8a6b00',
  '#ffc700',
  '#ffe14d',
  '#fff5b8',
  '#1f5c00',
  '#3f9c00',
  '#7ac70c',
  '#c4f07a',
  '#062f5c',
  '#1668ab',
  '#2f9de3',
  '#a8ddff',
  '#3d1054',
  '#8b3fa8',
  '#d06ee0',
  '#ff8ac0',
] as const;

/** Limites da espessura; o servidor recusa fora de 1..72. */
export const MIN_WIDTH = 1;
export const MAX_WIDTH = 64;

export type GameCanvasViewProps = {
  containerRef: RefObject<HTMLDivElement>;
  canvasRef: RefObject<HTMLCanvasElement>;
  canDraw: boolean;
  isDrawer: boolean;
  roundPhase: RoundPhase | null;
  drawerName: string | null;
  drawerWord: string | null;
  gameMode: GameMode;
  hintDisplay: string | null;
  wordChoices: readonly [string, string] | null;
  colorChoices: readonly [GameColor, GameColor] | null;
  colorRound: ServerEventOf<'round.color_palette'> | null;
  isSubmittingColorChoice: boolean;
  canRequestHint: boolean;
  hintsUsed: number;
  maxHints: number;
  roundResult: ServerEventOf<'round.ended'> | null;
  topicVote: TopicVote | null;
  hasRespondedToVote: boolean;
  isSubmittingVote: boolean;
  timerEndsAt: number | null;
  timerTotalSeconds: number;
  serverOffsetMs: number;
  tool: CanvasTool;
  color: string;
  width: number;
  opacity: number;
  canUndo: boolean;
  canRedo: boolean;
  palette: readonly string[];
  tools: readonly (typeof DRAW_TOOLS)[number][];
  onSelectTool: (tool: CanvasTool) => void;
  onSelectColor: (color: string) => void;
  onSelectWidth: (width: number) => void;
  onSelectOpacity: (opacity: number) => void;
  onUndo: () => void;
  onRedo: () => void;
  onClear: () => void;
  onChooseWord: (choiceIndex: number) => void;
  onChooseTargetColor: (choiceIndex: number) => void;
  onRequestHint: () => void;
  onSubmitTopicVote: () => void;
  onPointerDown: (event: React.PointerEvent<HTMLCanvasElement>) => void;
  onPointerMove: (event: React.PointerEvent<HTMLCanvasElement>) => void;
  onPointerUp: (event: React.PointerEvent<HTMLCanvasElement>) => void;
};

export type LiveStroke = {
  stroke: Stroke;
  pending: Stroke['points'];
};
