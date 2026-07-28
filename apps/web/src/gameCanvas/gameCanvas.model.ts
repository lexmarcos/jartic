import { useCallback, useEffect, useRef, useState } from 'react';

import type { DrawTool, Point, Stroke } from '../services/protocol/events';
import type { GameCanvasProps, LiveStroke } from './gameCanvas.types';

/** Pontos acumulados antes de mandar um lote pela rede. */
const CHUNK_SIZE = 20;
/** Intervalo máximo entre lotes, para o traço não "engasgar" no outro lado. */
const FLUSH_INTERVAL_MS = 60;
/** Distância mínima (em coordenadas normalizadas) para registrar um ponto. */
const MIN_DISTANCE = 0.002;
/** Altura 10% maior que a proporção compacta anterior. */
const CANVAS_HEIGHT_RATIO = (9 / 16) * 0.75 * 1.1;

function isFreehandTool(tool: DrawTool): boolean {
  return tool === 'pen' || tool === 'eraser';
}

function hexToRgb(color: string): [number, number, number] {
  return [
    Number.parseInt(color.slice(1, 3), 16),
    Number.parseInt(color.slice(3, 5), 16),
    Number.parseInt(color.slice(5, 7), 16),
  ];
}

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
  const { canDraw, send, subscribeToDrawing } = props;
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
    context.fillStyle = stroke.color;
    context.globalCompositeOperation =
      stroke.tool === 'eraser' ? 'destination-out' : 'source-over';
  }, []);

  const floodFill = useCallback((point: Point, color: string) => {
    const canvas = canvasRef.current;
    const context = contextRef.current;
    if (!canvas || !context) return;

    const image = context.getImageData(0, 0, canvas.width, canvas.height);
    const { data, width: imageWidth, height: imageHeight } = image;
    const startX = Math.min(imageWidth - 1, Math.max(0, Math.floor(point.x * imageWidth)));
    const startY = Math.min(imageHeight - 1, Math.max(0, Math.floor(point.y * imageHeight)));
    const startIndex = (startY * imageWidth + startX) * 4;
    const target: [number, number, number, number] = [
      data[startIndex],
      data[startIndex + 1],
      data[startIndex + 2],
      data[startIndex + 3],
    ];
    const [red, green, blue] = hexToRgb(color);

    if (target[0] === red && target[1] === green && target[2] === blue && target[3] === 255) {
      return;
    }

    const matchesTarget = (pixelIndex: number) =>
      data[pixelIndex] === target[0] &&
      data[pixelIndex + 1] === target[1] &&
      data[pixelIndex + 2] === target[2] &&
      data[pixelIndex + 3] === target[3];

    // Preenchimento scanline: usa pouca memória mesmo em telas retina grandes.
    const stack: Array<[number, number]> = [[startX, startY]];
    while (stack.length > 0) {
      const next = stack.pop();
      if (!next) break;
      const [seedX, seedY] = next;
      let y = seedY;
      let pixelIndex = (y * imageWidth + seedX) * 4;

      while (y >= 0 && matchesTarget(pixelIndex)) {
        y -= 1;
        pixelIndex -= imageWidth * 4;
      }
      y += 1;
      pixelIndex += imageWidth * 4;

      let reachesLeft = false;
      let reachesRight = false;
      while (y < imageHeight && matchesTarget(pixelIndex)) {
        data[pixelIndex] = red;
        data[pixelIndex + 1] = green;
        data[pixelIndex + 2] = blue;
        data[pixelIndex + 3] = 255;

        if (seedX > 0) {
          if (matchesTarget(pixelIndex - 4)) {
            if (!reachesLeft) stack.push([seedX - 1, y]);
            reachesLeft = true;
          } else {
            reachesLeft = false;
          }
        }

        if (seedX < imageWidth - 1) {
          if (matchesTarget(pixelIndex + 4)) {
            if (!reachesRight) stack.push([seedX + 1, y]);
            reachesRight = true;
          } else {
            reachesRight = false;
          }
        }

        y += 1;
        pixelIndex += imageWidth * 4;
      }
    }

    context.putImageData(image, 0, 0);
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

      if (stroke.tool === 'fill') {
        floodFill(stroke.points[0], stroke.color);
        return;
      }

      applyStyle(context, stroke);
      const start = stroke.points[0];
      const end = stroke.points[stroke.points.length - 1];
      const startX = start.x * canvasWidth;
      const startY = start.y * height;
      const endX = end.x * canvasWidth;
      const endY = end.y * height;

      context.beginPath();
      if (isFreehandTool(stroke.tool)) {
        context.moveTo(startX, startY);
        if (stroke.points.length === 1) {
          // Um toque isolado vira um ponto visível.
          context.lineTo(startX + 0.01, startY);
        } else {
          for (const point of stroke.points.slice(1)) {
            context.lineTo(point.x * canvasWidth, point.y * height);
          }
        }
        context.stroke();
      } else if (stroke.tool === 'line') {
        context.moveTo(startX, startY);
        context.lineTo(endX, endY);
        context.stroke();
      } else {
        const left = Math.min(startX, endX);
        const top = Math.min(startY, endY);
        const shapeWidth = Math.abs(endX - startX);
        const shapeHeight = Math.abs(endY - startY);

        if (stroke.tool === 'rectangle') {
          context.strokeRect(left, top, shapeWidth, shapeHeight);
        } else if (stroke.tool === 'rectangleFilled') {
          context.fillRect(left, top, shapeWidth, shapeHeight);
        } else if (stroke.tool === 'circle') {
          context.ellipse(
            left + shapeWidth / 2,
            top + shapeHeight / 2,
            Math.max(0.01, shapeWidth / 2),
            Math.max(0.01, shapeHeight / 2),
            0,
            0,
            Math.PI * 2,
          );
          context.stroke();
        } else if (stroke.tool === 'triangle') {
          context.moveTo(left + shapeWidth / 2, top);
          context.lineTo(left + shapeWidth, top + shapeHeight);
          context.lineTo(left, top + shapeHeight);
          context.closePath();
          context.stroke();
        }
      }
      context.globalCompositeOperation = 'source-over';
    },
    [applyStyle, floodFill],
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
      const cssWidth = Math.max(1, Math.round(container.clientWidth));
      const cssHeight = Math.max(1, Math.round(cssWidth * CANVAS_HEIGHT_RATIO));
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
    return subscribeToDrawing((event) => {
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
            if (isFreehandTool(existing.tool)) {
              let previous = existing.points[existing.points.length - 1];
              for (const point of event.points) {
                if (previous) drawSegment(existing, previous, point);
                existing.points.push(point);
                previous = point;
              }
            } else {
              existing.points.push(...event.points);
              redrawAll();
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
  }, [subscribeToDrawing, drawSegment, drawStroke, redrawAll]);

  // ------------------------------------------------- envio em lotes

  const sendStroke = useCallback(
    (stroke: Stroke) => {
      for (let index = 0; index < stroke.points.length; index += CHUNK_SIZE) {
        send({
          type: 'draw.stroke',
          strokeId: stroke.strokeId,
          color: stroke.color,
          width: stroke.width,
          tool: stroke.tool,
          points: stroke.points.slice(index, index + CHUNK_SIZE),
        });
      }
    },
    [send],
  );

  const flush = useCallback(() => {
    const live = liveRef.current;
    if (!live || live.pending.length === 0) return;

    send({
      type: 'draw.stroke',
      strokeId: live.stroke.strokeId,
      color: live.stroke.color,
      width: live.stroke.width,
      tool: live.stroke.tool,
      points: live.pending,
    });
    live.pending = [];
  }, [send]);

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
      if (!canDraw) return;

      const point = toNormalized(event);
      const stroke: Stroke = {
        strokeId: newStrokeId(),
        color: colorRef.current,
        width: widthRef.current,
        tool: toolRef.current,
        points: [point],
      };
      strokesRef.current.push(stroke);

      if (stroke.tool === 'fill') {
        drawStroke(stroke);
        sendStroke(stroke);
        redoRef.current = [];
        setCanRedo(false);
        setCanUndo(true);
        return;
      }

      event.currentTarget.setPointerCapture(event.pointerId);
      if (!isFreehandTool(stroke.tool)) {
        stroke.points.push(point);
      }
      liveRef.current = {
        stroke,
        pending: isFreehandTool(stroke.tool) ? [point] : [],
      };
      drawStroke(stroke);
    },
    [canDraw, toNormalized, drawStroke, sendStroke],
  );

  const handlePointerMove = useCallback(
    (event: React.PointerEvent<HTMLCanvasElement>) => {
      const live = liveRef.current;
      if (!canDraw || !live) return;

      const point = toNormalized(event);
      const last = live.stroke.points[live.stroke.points.length - 1];
      if (last && Math.hypot(point.x - last.x, point.y - last.y) < MIN_DISTANCE) return;

      if (isFreehandTool(live.stroke.tool)) {
        drawSegment(live.stroke, last, point);
        live.stroke.points.push(point);
        live.pending.push(point);
        if (live.pending.length >= CHUNK_SIZE) flush();
      } else {
        live.stroke.points[1] = point;
        redrawAll();
      }
    },
    [canDraw, toNormalized, drawSegment, flush, redrawAll],
  );

  const handlePointerUp = useCallback(
    (event: React.PointerEvent<HTMLCanvasElement>) => {
      const live = liveRef.current;
      if (!live) return;
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
      if (isFreehandTool(live.stroke.tool)) {
        flush();
      } else {
        sendStroke(live.stroke);
      }
      liveRef.current = null;
      redoRef.current = [];
      setCanRedo(false);
      setCanUndo(strokesRef.current.length > 0);
    },
    [flush, sendStroke],
  );

  // ------------------------------------------------- ações da barra

  const handleUndo = useCallback(() => {
    if (!canDraw) return;
    const stroke = strokesRef.current.pop();
    if (!stroke) return;

    redoRef.current.push(stroke);
    send({ type: 'draw.undo', strokeId: stroke.strokeId });
    redrawAll();
    setCanUndo(strokesRef.current.length > 0);
    setCanRedo(true);
  }, [canDraw, send, redrawAll]);

  const handleRedo = useCallback(() => {
    if (!canDraw) return;
    const stroke = redoRef.current.pop();
    if (!stroke) return;

    strokesRef.current.push(stroke);
    sendStroke(stroke);
    redrawAll();
    setCanUndo(true);
    setCanRedo(redoRef.current.length > 0);
  }, [canDraw, redrawAll, sendStroke]);

  const handleClear = useCallback(() => {
    if (!canDraw) return;
    strokesRef.current = [];
    redoRef.current = [];
    liveRef.current = null;
    send({ type: 'draw.clear' });
    redrawAll();
    setCanUndo(false);
    setCanRedo(false);
  }, [canDraw, send, redrawAll]);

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
