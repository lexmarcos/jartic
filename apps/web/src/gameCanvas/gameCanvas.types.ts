import type { RefObject } from 'react';

import type {
  ClientEvent,
  DrawTool,
  RoundPhase,
  ServerEventOf,
  Stroke,
} from '../services/protocol/events';
import type { DrawingListener } from '../services/roomConnection/roomConnection.types';

export type GameCanvasProps = {
  /** Somente o desenhista da rodada consegue riscar a tela. */
  canDraw: boolean;
  isDrawer: boolean;
  roundPhase: RoundPhase | null;
  drawerName: string | null;
  drawerWord: string | null;
  hintDisplay: string | null;
  wordChoices: readonly [string, string] | null;
  canRequestHint: boolean;
  hintsUsed: number;
  maxHints: number;
  roundResult: ServerEventOf<'round.ended'> | null;
  timerEndsAt: number | null;
  timerTotalSeconds: number;
  serverOffsetMs: number;
  send: (event: ClientEvent) => void;
  subscribeToDrawing: (listener: DrawingListener) => () => void;
  onChooseWord: (choiceIndex: number) => void;
  onRequestHint: () => void;
};

export const DRAW_TOOLS = [
  { value: 'pen', label: 'Lápis' },
  { value: 'eraser', label: 'Borracha' },
  { value: 'fill', label: 'Lata de tinta' },
  { value: 'line', label: 'Linha' },
  { value: 'rectangle', label: 'Retângulo' },
  { value: 'rectangleFilled', label: 'Retângulo preenchido' },
  { value: 'circle', label: 'Círculo' },
  { value: 'triangle', label: 'Triângulo' },
] as const satisfies readonly { value: DrawTool; label: string }[];

export const PALETTE = [
  '#000000',
  '#ffffff',
  '#7f7f7f',
  '#e63329',
  '#ff7a18',
  '#ffc700',
  '#7ac70c',
  '#1668ab',
  '#2f9de3',
  '#8b3fa8',
  '#a4522d',
  '#ff8ac0',
] as const;

/** `value` é a espessura enviada ao servidor; `dot` é só a prévia no botão. */
export const WIDTHS = [
  { value: 3, dot: 4 },
  { value: 6, dot: 6 },
  { value: 12, dot: 9 },
  { value: 24, dot: 13 },
  { value: 40, dot: 18 },
] as const;

export type GameCanvasViewProps = {
  containerRef: RefObject<HTMLDivElement>;
  canvasRef: RefObject<HTMLCanvasElement>;
  canDraw: boolean;
  isDrawer: boolean;
  roundPhase: RoundPhase | null;
  drawerName: string | null;
  drawerWord: string | null;
  hintDisplay: string | null;
  wordChoices: readonly [string, string] | null;
  canRequestHint: boolean;
  hintsUsed: number;
  maxHints: number;
  roundResult: ServerEventOf<'round.ended'> | null;
  timerEndsAt: number | null;
  timerTotalSeconds: number;
  serverOffsetMs: number;
  tool: DrawTool;
  color: string;
  width: number;
  canUndo: boolean;
  canRedo: boolean;
  palette: readonly string[];
  widths: readonly { value: number; dot: number }[];
  tools: typeof DRAW_TOOLS;
  onSelectTool: (tool: DrawTool) => void;
  onSelectColor: (color: string) => void;
  onSelectWidth: (width: number) => void;
  onUndo: () => void;
  onRedo: () => void;
  onClear: () => void;
  onChooseWord: (choiceIndex: number) => void;
  onRequestHint: () => void;
  onPointerDown: (event: React.PointerEvent<HTMLCanvasElement>) => void;
  onPointerMove: (event: React.PointerEvent<HTMLCanvasElement>) => void;
  onPointerUp: (event: React.PointerEvent<HTMLCanvasElement>) => void;
};

export type LiveStroke = {
  stroke: Stroke;
  pending: Stroke['points'];
};
