import type { PublicPlayer, RoomSnapshot } from '../protocol/events';
import type { RoomAction, RoomState } from './roomConnection.types';

const MAX_CHAT = 120;
const MAX_SEEN_EVENTS = 300;

export const initialRoomState: RoomState = {
  connection: 'connecting',
  snapshot: null,
  chat: [],
  secretWord: null,
  guessFeedback: null,
  roundResult: null,
  gameResult: null,
  closed: null,
  lastError: null,
  serverOffsetMs: 0,
  processedEventIds: [],
};

function withSnapshot(
  state: RoomState,
  update: (snapshot: RoomSnapshot) => RoomSnapshot,
): RoomState {
  if (!state.snapshot) return state;
  return { ...state, snapshot: update(state.snapshot) };
}

function withPlayers(state: RoomState, players: PublicPlayer[]): RoomState {
  return withSnapshot(state, (snapshot) => ({ ...snapshot, players }));
}

function appendChat(state: RoomState, message: RoomState['chat'][number]): RoomState {
  const chat = [...state.chat, message];
  return { ...state, chat: chat.slice(-MAX_CHAT) };
}

/**
 * Reducer puro do estado da sala.
 *
 * Ignora eventos repetidos pelo `eventId`, o que torna a reconexão segura
 * mesmo quando o servidor reenvia algo que já foi processado.
 */
export function roomReducer(state: RoomState, action: RoomAction): RoomState {
  switch (action.type) {
    case 'connection':
      return { ...state, connection: action.status };

    case 'dismiss-error':
      return { ...state, lastError: null };

    case 'server-event': {
      const { event } = action;
      if (state.processedEventIds.includes(event.eventId)) {
        return state;
      }

      const seen = [...state.processedEventIds, event.eventId].slice(-MAX_SEEN_EVENTS);
      const next = applyEvent({ ...state, processedEventIds: seen }, action);
      return next;
    }

    default:
      return state;
  }
}

function applyEvent(
  state: RoomState,
  action: Extract<RoomAction, { type: 'server-event' }>,
): RoomState {
  const { event } = action;

  switch (event.type) {
    case 'room.snapshot': {
      const { snapshot } = event;
      const keepRoundResult =
        snapshot.room.status === 'roundResults' ? state.roundResult : null;
      const keepGameResult = snapshot.room.status === 'gameResults' ? state.gameResult : null;

      return {
        ...state,
        snapshot,
        chat: snapshot.chat.slice(-MAX_CHAT),
        secretWord: snapshot.you.isDrawer ? state.secretWord : null,
        roundResult: keepRoundResult,
        gameResult: keepGameResult,
        serverOffsetMs: snapshot.serverTime - Date.now(),
      };
    }

    case 'room.state_changed':
      return withSnapshot(
        { ...state, serverOffsetMs: event.serverTime - Date.now() },
        (snapshot) => ({
          ...snapshot,
          room: { ...snapshot.room, status: event.status, statusLabel: event.statusLabel },
          phaseEndsAt: event.phaseEndsAt,
        }),
      );

    case 'room.settings_updated':
      return withSnapshot(state, (snapshot) => ({
        ...snapshot,
        room: { ...snapshot.room, settings: event.settings },
      }));

    case 'player.joined':
    case 'player.updated':
      return withPlayers(state, event.players);

    case 'player.left':
      return withPlayers(state, event.players);

    case 'leader.changed':
      return withSnapshot(withPlayers(state, event.players), (snapshot) => ({
        ...snapshot,
        room: { ...snapshot.room, leaderId: event.leaderId },
        you: { ...snapshot.you, isLeader: snapshot.you.id === event.leaderId },
      }));

    case 'game.started':
      return withSnapshot({ ...state, gameResult: null, roundResult: null }, (snapshot) => ({
        ...snapshot,
        room: { ...snapshot.room, totalRounds: event.totalRounds },
      }));

    case 'round.started':
      return withSnapshot(
        {
          ...state,
          roundResult: null,
          guessFeedback: null,
          serverOffsetMs: event.serverTime - Date.now(),
          secretWord: state.snapshot?.you.id === event.round.drawerId ? state.secretWord : null,
        },
        (snapshot) => ({
          ...snapshot,
          round: event.round,
          players: event.players,
          phaseEndsAt: null,
          room: {
            ...snapshot.room,
            status: 'playing',
            statusLabel: 'Partida em andamento',
            roundNumber: event.round.number,
          },
          you: {
            ...snapshot.you,
            isDrawer: snapshot.you.id === event.round.drawerId,
            hasGuessed: false,
          },
        }),
      );

    case 'round.secret_word':
      return { ...state, secretWord: event.word };

    case 'round.hint':
      return withSnapshot(state, (snapshot) =>
        snapshot.round && snapshot.round.id === event.roundId
          ? { ...snapshot, round: { ...snapshot.round, wordPattern: event.wordPattern } }
          : snapshot,
      );

    case 'chat.message':
      return appendChat(state, event.message);

    case 'guess.result':
      return {
        ...state,
        guessFeedback: { outcome: event.outcome, points: event.points, at: event.timestamp },
        ...(event.outcome === 'correct'
          ? {
              snapshot: state.snapshot
                ? { ...state.snapshot, you: { ...state.snapshot.you, hasGuessed: true } }
                : null,
            }
          : {}),
      };

    case 'score.updated':
      return withSnapshot(state, (snapshot) => ({
        ...snapshot,
        players: event.players,
        scoreboard: event.scoreboard,
      }));

    case 'round.ended':
      return withSnapshot(
        {
          ...state,
          roundResult: event,
          secretWord: null,
          serverOffsetMs: event.serverTime - Date.now(),
        },
        (snapshot) => ({
          ...snapshot,
          round: null,
          phaseEndsAt: event.nextPhaseEndsAt,
          scoreboard: event.scoreboard,
          room: {
            ...snapshot.room,
            status: 'roundResults',
            statusLabel: 'Resultado da rodada',
          },
        }),
      );

    case 'game.ended':
      return withSnapshot(
        {
          ...state,
          gameResult: event,
          roundResult: null,
          secretWord: null,
          serverOffsetMs: event.serverTime - Date.now(),
        },
        (snapshot) => ({
          ...snapshot,
          round: null,
          phaseEndsAt: event.decisionEndsAt,
          scoreboard: event.scoreboard,
          room: {
            ...snapshot.room,
            status: 'gameResults',
            statusLabel: 'Próxima partida em breve',
          },
        }),
      );

    case 'room.closed':
      return { ...state, closed: event, connection: 'closed' };

    case 'error':
      return { ...state, lastError: event.message };

    default:
      return state;
  }
}
