import { useCallback, useEffect, useMemo, useReducer, useRef } from 'react';

import { socketUrl } from '../http/client';
import { parseServerEvent, type ClientEvent } from '../protocol/events';
import type { StoredSession } from '../session';
import { initialRoomState, roomReducer } from './roomConnection.reducer';
import type { DrawingListener, RoomConnection } from './roomConnection.types';

const BACKOFF_MS = [800, 1600, 3200, 5000, 8000];

/**
 * Dono da conexão WebSocket da sala.
 *
 * Reconecta com backoff preservando a identidade temporária e trata o estado
 * oficial como única fonte de verdade. Eventos de desenho não passam pelo
 * reducer: vão direto aos ouvintes do canvas para não re-renderizar a página
 * a cada traço.
 */
export function useRoomConnectionModel(
  roomId: string,
  session: StoredSession | null,
): RoomConnection {
  const [state, dispatch] = useReducer(roomReducer, initialRoomState);

  const socketRef = useRef<WebSocket | null>(null);
  const listenersRef = useRef(new Set<DrawingListener>());
  const attemptRef = useRef(0);
  const retryTimerRef = useRef<number | null>(null);
  const terminatedRef = useRef(false);

  const subscribeToDrawing = useCallback((listener: DrawingListener) => {
    listenersRef.current.add(listener);
    return () => {
      listenersRef.current.delete(listener);
    };
  }, []);

  const send = useCallback((event: ClientEvent) => {
    const socket = socketRef.current;
    if (socket && socket.readyState === WebSocket.OPEN) {
      socket.send(JSON.stringify(event));
    }
  }, []);

  const dismissError = useCallback(() => dispatch({ type: 'dismiss-error' }), []);
  const dismissNotice = useCallback(() => dispatch({ type: 'dismiss-notice' }), []);

  const token = session?.sessionToken ?? null;

  useEffect(() => {
    if (!token) return;

    let disposed = false;
    terminatedRef.current = false;
    attemptRef.current = 0;

    const emitDrawing: DrawingListener = (event) => {
      listenersRef.current.forEach((listener) => listener(event));
    };

    const connect = () => {
      if (disposed) return;

      dispatch({
        type: 'connection',
        status: attemptRef.current === 0 ? 'connecting' : 'reconnecting',
      });

      const socket = new WebSocket(socketUrl(roomId, token));
      socketRef.current = socket;

      socket.onopen = () => {
        attemptRef.current = 0;
        dispatch({ type: 'connection', status: 'open' });
        socket.send(JSON.stringify({ type: 'join_room' } satisfies ClientEvent));
      };

      socket.onmessage = (message) => {
        const event = parseServerEvent(String(message.data));
        if (!event) return;

        if (
          event.type === 'draw.stroke' ||
          event.type === 'draw.clear' ||
          event.type === 'draw.undo'
        ) {
          emitDrawing(event);
          return;
        }

        if (event.type === 'room.snapshot') {
          emitDrawing({ type: 'draw.reset', strokes: event.snapshot.strokes });
        }
        if (event.type === 'round.started' || event.type === 'round.ended') {
          emitDrawing({ type: 'draw.reset', strokes: [] });
        }
        if (event.type === 'room.closed') {
          terminatedRef.current = true;
        }

        dispatch({ type: 'server-event', event });
      };

      socket.onerror = () => socket.close();

      socket.onclose = () => {
        socketRef.current = null;
        if (disposed) return;

        if (terminatedRef.current) {
          dispatch({ type: 'connection', status: 'closed' });
          return;
        }

        const delay = BACKOFF_MS[Math.min(attemptRef.current, BACKOFF_MS.length - 1)];
        attemptRef.current += 1;
        dispatch({ type: 'connection', status: 'reconnecting' });
        retryTimerRef.current = window.setTimeout(connect, delay);
      };
    };

    connect();

    return () => {
      disposed = true;
      if (retryTimerRef.current !== null) {
        window.clearTimeout(retryTimerRef.current);
        retryTimerRef.current = null;
      }
      const socket = socketRef.current;
      socketRef.current = null;
      if (socket) {
        socket.onclose = null;
        socket.onerror = null;
        socket.onmessage = null;
        socket.close();
      }
    };
  }, [roomId, token]);

  return useMemo(
    () => ({ ...state, roomId, send, subscribeToDrawing, dismissError, dismissNotice }),
    [state, roomId, send, subscribeToDrawing, dismissError, dismissNotice],
  );
}
