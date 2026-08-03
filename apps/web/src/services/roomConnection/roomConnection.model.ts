import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';

import { trackServerEvent } from '../../shared/analytics/track';
import { socketUrl } from '../http/client';
import { parseServerEvent, type ClientEvent } from '../protocol/events';
import type { StoredSession } from '../session';
import { initialRoomState, roomReducer } from './roomConnection.reducer';
import type { DrawingListener, RoomConnection } from './roomConnection.types';

/**
 * Escada de espera entre tentativas.
 *
 * O teto é baixo de propósito: o servidor guarda a vaga por
 * `PLAYER_RECONNECT_GRACE_SECONDS` antes de tirar o jogador da sala, e uma
 * espera longa demais desperdiçaria essa janela justamente quando ela vale
 * mais. Cabem sete tentativas nos primeiros 20 segundos.
 */
const BACKOFF_MS = [500, 1000, 2000, 3000, 4000];

/**
 * Depois disso paramos de insistir sozinhos e passamos a decisão ao jogador.
 * Uma aba esquecida não deve martelar o servidor para sempre.
 */
const MAX_ATTEMPTS = 10;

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

  // Recriar o efeito é o próprio recomeço: derruba o socket antigo, zera o
  // contador de tentativas e conecta de novo.
  const [retryNonce, setRetryNonce] = useState(0);
  const retry = useCallback(() => setRetryNonce((value) => value + 1), []);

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

        trackServerEvent(event);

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

        // Um upgrade recusado (sessão inválida, sala encerrada) chega aqui
        // igual a uma queda de rede: o navegador não expõe o status HTTP. Por
        // isso o critério de desistência é a quantidade de tentativas.
        if (attemptRef.current >= MAX_ATTEMPTS) {
          dispatch({ type: 'connection', status: 'failed' });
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
  }, [roomId, token, retryNonce]);

  return useMemo(
    () => ({ ...state, roomId, send, subscribeToDrawing, dismissError, dismissNotice, retry }),
    [state, roomId, send, subscribeToDrawing, dismissError, dismissNotice, retry],
  );
}
