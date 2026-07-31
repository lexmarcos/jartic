import type { PublicPlayer, RoomSnapshot } from '../protocol/events';
import type { RoomAction, RoomState } from './roomConnection.types';

const MAX_CHAT = 120;
const MAX_SEEN_EVENTS = 300;

export const initialRoomState: RoomState = {
  connection: 'connecting',
  snapshot: null,
  chat: [],
  secretWord: null,
  maxHints: 0,
  wordChoices: null,
  colorChoices: null,
  colorPalette: null,
  notice: null,
  guessFeedback: null,
  roundResult: null,
  gameResult: null,
  topicVoteResult: null,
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

    case 'dismiss-notice':
      return { ...state, notice: null };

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
      const sameRound = state.snapshot?.round?.id === snapshot.round?.id;
      const keepRoundResult =
        snapshot.room.status === 'roundResults' || snapshot.room.status === 'topicVote'
          ? state.roundResult
          : null;
      const keepGameResult = snapshot.room.status === 'gameResults' ? state.gameResult : null;

      return {
        ...state,
        snapshot,
        chat: snapshot.chat.slice(-MAX_CHAT),
        secretWord:
          snapshot.you.isDrawer &&
          sameRound &&
          (snapshot.round?.phase === 'starting' || snapshot.round?.phase === 'drawing')
            ? state.secretWord
            : null,
        maxHints:
          snapshot.you.isDrawer &&
          sameRound &&
          (snapshot.round?.phase === 'starting' || snapshot.round?.phase === 'drawing')
            ? state.maxHints
            : 0,
        wordChoices:
          snapshot.you.isDrawer && sameRound && snapshot.round?.phase === 'choosing'
            ? state.wordChoices
            : null,
        colorChoices:
          snapshot.you.isDrawer && sameRound && snapshot.round?.phase === 'choosing'
            ? state.colorChoices
            : null,
        colorPalette:
          snapshot.you.isDrawer && sameRound && snapshot.round?.phase === 'drawing'
            ? state.colorPalette
            : null,
        roundResult: keepRoundResult,
        gameResult: keepGameResult,
        topicVoteResult: snapshot.room.status === 'topicVote' ? state.topicVoteResult : null,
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
      return withSnapshot(
        {
          ...state,
          gameResult: null,
          roundResult: null,
          topicVoteResult: null,
          colorChoices: null,
          colorPalette: null,
        },
        (snapshot) => ({
          ...snapshot,
          wordSubmission: undefined,
          room: {
            ...snapshot.room,
            settings: { ...snapshot.room.settings, scoreTarget: event.scoreTarget },
          },
        }),
      );

    case 'word_submission.started':
      return withSnapshot(
        { ...state, serverOffsetMs: event.serverTime - Date.now() },
        (snapshot) => ({
          ...snapshot,
          wordSubmission: event.submission,
          phaseEndsAt: event.submission.endsAt,
          room: {
            ...snapshot.room,
            status: 'wordSubmission',
            statusLabel: 'Escolhendo palavras',
          },
        }),
      );

    case 'word_submission.updated':
      return withSnapshot(
        { ...state, serverOffsetMs: event.serverTime - Date.now() },
        (snapshot) => ({
          ...snapshot,
          wordSubmission: snapshot.wordSubmission
            ? { ...snapshot.wordSubmission, players: event.players }
            : undefined,
        }),
      );

    case 'round.started': {
      const isCurrentDrawer = state.snapshot?.you.id === event.round.drawerId;
      const sameRound = state.snapshot?.round?.id === event.round.id;
      return withSnapshot(
        {
          ...state,
          roundResult: null,
          topicVoteResult: null,
          guessFeedback: null,
          serverOffsetMs: event.serverTime - Date.now(),
          secretWord:
            isCurrentDrawer &&
            sameRound &&
            (event.round.phase === 'starting' || event.round.phase === 'drawing')
              ? state.secretWord
              : null,
          maxHints:
            isCurrentDrawer &&
            sameRound &&
            (event.round.phase === 'starting' || event.round.phase === 'drawing')
              ? state.maxHints
              : 0,
          wordChoices:
            isCurrentDrawer && sameRound && event.round.phase === 'choosing'
              ? state.wordChoices
              : null,
          colorChoices:
            isCurrentDrawer && sameRound && event.round.phase === 'choosing'
              ? state.colorChoices
              : null,
          colorPalette:
            isCurrentDrawer && sameRound && event.round.phase === 'drawing'
              ? state.colorPalette
              : null,
        },
        (snapshot) => ({
          ...snapshot,
          round: event.round,
          players: event.players,
          phaseEndsAt: null,
          topicVote: undefined,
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
    }

    case 'round.word_choices':
      if (
        !state.snapshot?.you.isDrawer ||
        state.snapshot.round?.id !== event.roundId ||
        state.snapshot.round.phase !== 'choosing'
      ) {
        return state;
      }
      return { ...state, wordChoices: event, colorChoices: null, colorPalette: null };

    case 'round.color_choices':
      if (
        !state.snapshot?.you.isDrawer ||
        state.snapshot.round?.id !== event.roundId ||
        state.snapshot.round.phase !== 'choosing'
      ) {
        return state;
      }
      return { ...state, colorChoices: event, wordChoices: null, colorPalette: null };

    case 'round.color_palette':
      if (
        !state.snapshot?.you.isDrawer ||
        state.snapshot.round?.id !== event.roundId ||
        state.snapshot.round.phase !== 'drawing'
      ) {
        return state;
      }
      return {
        ...state,
        colorPalette: event,
        colorChoices: null,
        wordChoices: null,
      };

    case 'round.secret_word':
      if (
        !state.snapshot?.you.isDrawer ||
        state.snapshot.round?.id !== event.roundId ||
        (state.snapshot.round.phase !== 'starting' && state.snapshot.round.phase !== 'drawing')
      ) {
        return state;
      }
      return {
        ...state,
        secretWord: event.word,
        maxHints: event.maxHints,
        wordChoices: null,
        colorChoices: null,
        colorPalette: null,
      };

    case 'round.hint':
      return withSnapshot(state, (snapshot) =>
        snapshot.round && snapshot.round.id === event.roundId
          ? {
              ...snapshot,
              round: {
                ...snapshot.round,
                hintCount: event.hintNumber,
                roundValue: event.roundValue,
                ...(event.wordLength !== undefined ? { wordLength: event.wordLength } : {}),
                ...(event.wordPattern !== undefined ? { wordPattern: event.wordPattern } : {}),
              },
            }
          : snapshot,
      );

    case 'round.skipped':
      return withSnapshot(
        {
          ...state,
          notice: `${event.drawerName} perdeu a vez antes de iniciar o desenho.`,
          wordChoices: null,
          colorChoices: null,
          colorPalette: null,
          secretWord: null,
          maxHints: 0,
          serverOffsetMs: event.serverTime - Date.now(),
        },
        (snapshot) => ({
          ...snapshot,
          round: snapshot.round?.id === event.roundId ? null : snapshot.round,
          you: { ...snapshot.you, isDrawer: false },
        }),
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
        round: snapshot.round
          ? {
              ...snapshot.round,
              correctCount: event.players.filter(
                (player) => player.hasGuessed && player.id !== snapshot.round?.drawerId,
              ).length,
            }
          : null,
      }));

    case 'round.ended':
      return withSnapshot(
        {
          ...state,
          roundResult: event,
          secretWord: null,
          maxHints: 0,
          wordChoices: null,
          colorChoices: null,
          colorPalette: null,
          serverOffsetMs: event.serverTime - Date.now(),
        },
        (snapshot) => ({
          ...snapshot,
          round: null,
          phaseEndsAt: event.nextPhaseEndsAt,
          scoreboard: event.scoreboard,
          room: {
            ...snapshot.room,
            status: snapshot.room.settings.gameMode === 'custom' ? 'topicVote' : 'roundResults',
            statusLabel:
              snapshot.room.settings.gameMode === 'custom'
                ? 'Votação da rodada'
                : 'Resultado da rodada',
          },
        }),
      );

    case 'topic_vote.started':
    case 'topic_vote.updated':
      return withSnapshot(
        { ...state, serverOffsetMs: event.serverTime - Date.now() },
        (snapshot) => ({
          ...snapshot,
          topicVote: event.vote,
          phaseEndsAt: event.vote.endsAt,
          room: {
            ...snapshot.room,
            status: 'topicVote',
            statusLabel: 'Votação da rodada',
          },
        }),
      );

    case 'topic_vote.finished':
      return withSnapshot(
        {
          ...state,
          topicVoteResult: event,
          notice:
            event.approved && state.notice
              ? state.notice
              : event.approved
                ? 'O desenho foi considerado fora do assunto.'
                : 'A denúncia não alcançou a maioria.',
          serverOffsetMs: event.serverTime - Date.now(),
        },
        (snapshot) => ({ ...snapshot, topicVote: undefined, phaseEndsAt: null }),
      );

    case 'score.corrected':
      return withSnapshot(
        {
          ...state,
          notice: `O desenho foi considerado fora do assunto. ${event.drawerName} perdeu ${event.removedPoints} pontos da rodada e recebeu uma penalidade de ${event.penaltyPoints} pontos.`,
        },
        (snapshot) => ({
          ...snapshot,
          scoreboard: event.scoreboard,
          players: event.players,
        }),
      );

    case 'game.ended':
      return withSnapshot(
        {
          ...state,
          gameResult: event,
          roundResult: null,
          topicVoteResult: null,
          secretWord: null,
          maxHints: 0,
          wordChoices: null,
          colorChoices: null,
          colorPalette: null,
          serverOffsetMs: event.serverTime - Date.now(),
        },
        (snapshot) => ({
          ...snapshot,
          round: null,
          topicVote: undefined,
          phaseEndsAt: event.decisionEndsAt,
          scoreboard: event.scoreboard,
          room: {
            ...snapshot.room,
            status: 'gameResults',
            statusLabel: 'Próxima partida em breve',
            winnerIds: event.winnerIds,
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
