import { useCallback, useEffect, useRef, useState } from 'react';

import type { DrawTool, Point, Stroke } from '../services/protocol/events';
import type { GameCanvasProps, LiveStroke } from './gameCanvas.types';

/** Pontos acumulados antes de mandar um lote pela rede. */
const CHUNK_SIZE = 20;
/** Intervalo máximo entre lotes, para o traço não "engasgar" no outro lado. */
const FLUSH_INTERVAL_MS = 60;
/** Distância mínima (em coordenadas normalizadas) para registrar um ponto. */
const MIN_DISTANCE = 0.002;

function newStrokeId(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Motor do quadro de desenho.
 *
 * As coordenadas viajam normalizadas entre 0 e 1, então o desenho se reproduz
 * igual em qualquer resolução. Os traços são desenhados de forma imperativa —
 * nenhum ponto passa pelo estado do React.
 */
export function useGameCanvasModel(props: GameCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const contextRef = useRef<CanvasRenderingContext2D | null>(null);
  const sizeRef = useRef({ width: 0, height: 0 });

  const strokesRef = useRef<Stroke[]>([]);
  const liveRef = useRef<LiveStroke | null>(null);
  const redoRef = useRef<Stroke[]>([]);
  const flushTimerRef = useRef<number | null>(null);

  const [tool, setTool] = useState<DrawTool>('pen');
  const [color, setColor] = useState('#000000');
  const [width, setWidth] = useState(6);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  const toolRef = useRef(tool);
  const colorRef = useRef(color);
  const widthRef = useRef(width);
  toolRef.current = tool;
  colorRef.current = color;
  widthRef.current = width;

  // ------------------------------------------------------------- desenho

  const applyStyle = useCallback((context: CanvasRenderingContext2D, stroke: Stroke) => {
    const { width: canvasWidth } = sizeRef.current;
    context.lineCap = 'round';
    context.lineJoin = 'round';
    context.lineWidth = Math.max(1, (stroke.width / 900) * canvasWidth);
    context.strokeStyle = stroke.color;
    context.globalCompositeOperation =
      stroke.tool === 'eraser' ? 'destination-out' : 'source-over';
  }, []);

  const drawSegment = useCallback(
    (stroke: Stroke, from: Point, to: Point) => {
      const context = contextRef.current;
      if (!context) return;
      const { width: canvasWidth, height } = sizeRef.current;

      applyStyle(context, stroke);
      context.beginPath();
      context.moveTo(from.x * canvasWidth, from.y * height);
      context.lineTo(to.x * canvasWidth, to.y * height);
      context.stroke();
      context.globalCompositeOperation = 'source-over';
    },
    [applyStyle],
  );

  const drawStroke = useCallback(
    (stroke: Stroke) => {
      const context = contextRef.current;
      if (!context || stroke.points.length === 0) return;
      const { width: canvasWidth, height } = sizeRef.current;

      applyStyle(context, stroke);
      context.beginPath();
      context.moveTo(stroke.points[0].x * canvasWidth, stroke.points[0].y * height);
      if (stroke.points.length === 1) {
        // Um toque isolado vira um ponto visível.
        context.lineTo(stroke.points[0].x * canvasWidth + 0.01, stroke.points[0].y * height);
      } else {
        for (const point of stroke.points.slice(1)) {
          context.lineTo(point.x * canvasWidth, point.y * height);
        }
      }
      context.stroke();
      context.globalCompositeOperation = 'source-over';
    },
    [applyStyle],
  );

  const redrawAll = useCallback(() => {
    const context = contextRef.current;
    if (!context) return;
    const { width: canvasWidth, height } = sizeRef.current;

    context.globalCompositeOperation = 'source-over';
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvasWidth, height);
    for (const stroke of strokesRef.current) {
      drawStroke(stroke);
    }
  }, [drawStroke]);

  // ------------------------------------------------- dimensionamento real

  useEffect(() => {
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const cssWidth = Math.max(1, Math.round(rect.width));
      const cssHeight = Math.max(1, Math.round(cssWidth * 0.62));
      const ratio = window.devicePixelRatio || 1;

      canvas.width = cssWidth * ratio;
      canvas.height = cssHeight * ratio;
      canvas.style.height = `${cssHeight}px`;

      const context = canvas.getContext('2d');
      if (!context) return;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      contextRef.current = context;
      sizeRef.current = { width: cssWidth, height: cssHeight };
      redrawAll();
    };

    resize();

    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(resize);
    observer.observe(container);
    return () => observer.disconnect();
  }, [redrawAll]);

  // ------------------------------------------------- eventos remotos

  useEffect(() => {
    return props.subscribeToDrawing((event) => {
      switch (event.type) {
        case 'draw.reset': {
          strokesRef.current = event.strokes.map((stroke) => ({ ...stroke }));
          liveRef.current = null;
          redoRef.current = [];
          setCanUndo(false);
          setCanRedo(false);
          redrawAll();
          break;
        }
        case 'draw.stroke': {
          const existing = strokesRef.current.find(
            (stroke) => stroke.strokeId === event.strokeId,
          );
          if (existing) {
            let previous = existing.points[existing.points.length - 1];
            for (const point of event.points) {
              if (previous) drawSegment(existing, previous, point);
              existing.points.push(point);
              previous = point;
            }
          } else {
            const stroke: Stroke = {
              strokeId: event.strokeId,
              color: event.color,
              width: event.width,
              tool: event.tool,
              points: [...event.points],
            };
            strokesRef.current.push(stroke);
            drawStroke(stroke);
          }
          break;
        }
        case 'draw.clear': {
          strokesRef.current = [];
          redrawAll();
          break;
        }
        case 'draw.undo': {
          strokesRef.current = strokesRef.current.filter(
            (stroke) => stroke.strokeId !== event.strokeId,
          );
          redrawAll();
          break;
        }
      }
    });
  }, [props, drawSegment, drawStroke, redrawAll]);

  // ------------------------------------------------- envio em lotes

  const flush = useCallback(() => {
    const live = liveRef.current;
    if (!live || live.pending.length === 0) return;

    props.send({
      type: 'draw.stroke',
      strokeId: live.stroke.strokeId,
      color: live.stroke.color,
      width: live.stroke.width,
      tool: live.stroke.tool,
      points: live.pending,
    });
    live.pending = [];
  }, [props]);

  useEffect(() => {
    flushTimerRef.current = window.setInterval(flush, FLUSH_INTERVAL_MS);
    return () => {
      if (flushTimerRef.current !== null) window.clearInterval(flushTimerRef.current);
    };
  }, [flush]);

  // ------------------------------------------------- entrada do ponteiro

  const toNormalized = useCallback((event: React.PointerEvent<HTMLCanvasElement>): Point => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    return {
      x: Math.min(1, Math.max(0, (event.clientX - rect.left) / Math.max(1, rect.width))),
      y: Math.min(1, Math.max(0, (event.clientY - rect.top) / Math.max(1, rect.height))),
    };
  }, []);

  const handlePointerDown = useCallback(
    (event: React.PointerEvent<HTMLCanvasElement>) => {
      if (!props.canDraw) return;
      event.currentTarget.setPointerCapture(event.pointerId);

      const point = toNormalized(event);
      const stroke: Stroke = {
        strokeId: newStrokeId(),
        color: colorRef.current,
        width: widthRef.current,
        tool: toolRef.current,
        points: [point],
      };
      strokesRef.current.push(stroke);
      liveRef.current = { stroke, pending: [point] };
      drawStroke(stroke);
    },
    [props.canDraw, toNormalized, drawStroke],
  );

  const handlePointerMove = useCallback(
    (event: React.PointerEvent<HTMLCanvasElement>) => {
      const live = liveRef.current;
      if (!props.canDraw || !live) return;

      const point = toNormalized(event);
      const last = live.stroke.points[live.stroke.points.length - 1];
      if (last && Math.hypot(point.x - last.x, point.y - last.y) < MIN_DISTANCE) return;

      drawSegment(live.stroke, last, point);
      live.stroke.points.push(point);
      live.pending.push(point);

      if (live.pending.length >= CHUNK_SIZE) flush();
    },
    [props.canDraw, toNormalized, drawSegment, flush],
  );

  const handlePointerUp = useCallback(
    (event: React.PointerEvent<HTMLCanvasElement>) => {
      if (!liveRef.current) return;
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
      flush();
      liveRef.current = null;
      redoRef.current = [];
      setCanRedo(false);
      setCanUndo(strokesRef.current.length > 0);
    },
    [flush],
  );

  // ------------------------------------------------- ações da barra

  const handleUndo = useCallback(() => {
    if (!props.canDraw) return;
    const stroke = strokesRef.current.pop();
    if (!stroke) return;

    redoRef.current.push(stroke);
    props.send({ type: 'draw.undo', strokeId: stroke.strokeId });
    redrawAll();
    setCanUndo(strokesRef.current.length > 0);
    setCanRedo(true);
  }, [props, redrawAll]);

  const handleRedo = useCallback(() => {
    if (!props.canDraw) return;
    const stroke = redoRef.current.pop();
    if (!stroke) return;

    strokesRef.current.push(stroke);
    // Reenvia em lotes para respeitar o limite de pontos por evento.
    for (let index = 0; index < stroke.points.length; index += CHUNK_SIZE) {
      props.send({
        type: 'draw.stroke',
        strokeId: stroke.strokeId,
        color: stroke.color,
        width: stroke.width,
        tool: stroke.tool,
        points: stroke.points.slice(index, index + CHUNK_SIZE),
      });
    }
    redrawAll();
    setCanUndo(true);
    setCanRedo(redoRef.current.length > 0);
  }, [props, redrawAll]);

  const handleClear = useCallback(() => {
    if (!props.canDraw) return;
    strokesRef.current = [];
    redoRef.current = [];
    liveRef.current = null;
    props.send({ type: 'draw.clear' });
    redrawAll();
    setCanUndo(false);
    setCanRedo(false);
  }, [props, redrawAll]);

  return {
    containerRef,
    canvasRef,
    tool,
    color,
    width,
    canUndo,
    canRedo,
    setTool,
    setColor,
    setWidth,
    handleUndo,
    handleRedo,
    handleClear,
    handlePointerDown,
    handlePointerMove,
    handlePointerUp,
  };
}
