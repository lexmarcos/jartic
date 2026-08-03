import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ServerEvent } from '../services/protocol/events';
import {
  clearSeenEventIds,
  toAnalyticsEvents,
  trackEvent,
  trackServerEvent,
} from '../shared/analytics/track';

function envelope(eventId: string) {
  return { eventId, timestamp: 1_700_000_000_000 };
}

function gameStarted(eventId = 'ev-game-started'): ServerEvent {
  return { ...envelope(eventId), type: 'game.started', scoreTarget: 120, serverTime: 0 };
}

function wordSubmissionStarted(eventId = 'ev-word-submission'): ServerEvent {
  return {
    ...envelope(eventId),
    type: 'word_submission.started',
    submission: {
      endsAt: 0,
      maxWordsPerPlayer: 3,
      players: [{ playerId: 'p1', nickname: 'Suel', status: 'choosingWords', wordCount: 0 }],
      yourWords: [],
    },
    serverTime: 0,
  };
}

function roundStarted(eventId = 'ev-round-started'): ServerEvent {
  return {
    ...envelope(eventId),
    type: 'round.started',
    round: {
      id: 'round-1',
      number: 2,
      drawerId: 'p1',
      drawerName: 'Suel',
      phase: 'drawing',
      durationSeconds: 90,
      correctCount: 0,
    },
    players: [
      {
        id: 'p1',
        nickname: 'Suel',
        score: 10,
        roundScore: 0,
        connected: true,
        isLeader: true,
        isDrawing: true,
        hasGuessed: false,
      },
    ],
    serverTime: 0,
  };
}

function roundEnded(eventId = 'ev-round-ended'): ServerEvent {
  return {
    ...envelope(eventId),
    type: 'round.ended',
    roundId: 'round-1',
    reason: 'timeUp',
    word: 'pipa',
    drawerId: 'p1',
    drawerName: 'Suel',
    drawerPoints: 5,
    hits: [{ playerId: 'p2', nickname: 'Ana', points: 20, position: 1 }],
    scoreboard: [],
    nextPhaseEndsAt: 0,
    serverTime: 0,
  };
}

function guessResult(eventId = 'ev-guess-result'): ServerEvent {
  return {
    ...envelope(eventId),
    type: 'guess.result',
    outcome: 'correct',
    points: 15,
    text: 'pipa',
  };
}

function gameEnded(eventId = 'ev-game-ended'): ServerEvent {
  return {
    ...envelope(eventId),
    type: 'game.ended',
    winnerId: 'p1',
    winnerIds: ['p1'],
    podium: [{ playerId: 'p1', nickname: 'Suel', score: 40, position: 1 }],
    scoreboard: [],
    decisionEndsAt: 0,
    serverTime: 0,
  };
}

function roomClosed(eventId = 'ev-room-closed'): ServerEvent {
  return {
    ...envelope(eventId),
    type: 'room.closed',
    reason: 'leaderFinished',
    message: 'A sala foi encerrada.',
  };
}

describe('trackEvent', () => {
  beforeEach(() => {
    window.gtag = vi.fn();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    window.gtag = undefined;
  });

  it('dispara o evento com nome e parâmetros no gtag', () => {
    const params = {
      theme: 'Animais brasileiros',
      game_mode: 'classic',
      max_players: 8,
      score_target: 120,
      max_words_per_player: 3,
      round_duration_seconds: 90,
      is_public: true,
      allow_join_in_progress: false,
      language: 'pt-BR',
    };

    trackEvent('create_room', params);

    expect(window.gtag).toHaveBeenCalledWith('event', 'create_room', params);
  });

  it('rejeita em tempo de compilação nome ou parâmetros errados', () => {
    // @ts-expect-error — nome de evento digitado errado não compila.
    trackEvent('create_rooom', {});
    // @ts-expect-error — parâmetro de outro evento não compila.
    trackEvent('create_room', { wrong_param: 1 });
  });

  it('degrada em silêncio sem gtag ou com gtag quebrado', () => {
    window.gtag = undefined;
    expect(() => trackEvent('create_flow_started', {})).not.toThrow();

    window.gtag = vi.fn().mockImplementation(() => {
      throw new Error('gtag falhou');
    });
    expect(() => trackEvent('create_flow_started', {})).not.toThrow();
  });
});

describe('toAnalyticsEvents', () => {
  it('mapeia game.started', () => {
    expect(toAnalyticsEvents(gameStarted())).toEqual([
      { name: 'game_started', params: { score_target: 120 } },
    ]);
  });

  it('mapeia word_submission.started', () => {
    expect(toAnalyticsEvents(wordSubmissionStarted())).toEqual([
      {
        name: 'word_submission_started',
        params: { max_words_per_player: 3, player_count: 1 },
      },
    ]);
  });

  it('mapeia round.started', () => {
    expect(toAnalyticsEvents(roundStarted())).toEqual([
      {
        name: 'round_started',
        params: { round_number: 2, duration_seconds: 90, player_count: 1 },
      },
    ]);
  });

  it('mapeia round.ended sem vazar a palavra', () => {
    expect(toAnalyticsEvents(roundEnded())).toEqual([
      {
        name: 'round_ended',
        params: { reason: 'timeUp', hits_count: 1, drawer_points: 5, word_length: 4 },
      },
    ]);
  });

  it('mapeia guess.result sem vazar o texto do palpite', () => {
    expect(toAnalyticsEvents(guessResult())).toEqual([
      { name: 'guess_result', params: { outcome: 'correct', points: 15 } },
    ]);
  });

  it('mapeia game.ended', () => {
    expect(toAnalyticsEvents(gameEnded())).toEqual([
      { name: 'game_ended', params: { winner_count: 1, player_count: 1 } },
    ]);
  });

  it('mapeia room.closed', () => {
    expect(toAnalyticsEvents(roomClosed())).toEqual([
      { name: 'room_closed', params: { reason: 'leaderFinished' } },
    ]);
  });

  it('ignora eventos de estado e de desenho', () => {
    expect(toAnalyticsEvents({ ...envelope('e1'), type: 'pong', serverTime: 0 })).toBeNull();
    expect(
      toAnalyticsEvents({
        ...envelope('e2'),
        type: 'error',
        code: 'room_not_found',
        message: 'Sala não encontrada.',
      }),
    ).toBeNull();
    expect(
      toAnalyticsEvents({
        ...envelope('e3'),
        type: 'chat.message',
        message: {
          id: 'm1',
          kind: 'player',
          authorId: 'p1',
          authorName: 'Suel',
          text: 'oi',
        },
      }),
    ).toBeNull();
    expect(
      toAnalyticsEvents({
        ...envelope('e4'),
        type: 'player.joined',
        player: {
          id: 'p2',
          nickname: 'Ana',
          score: 0,
          roundScore: 0,
          connected: true,
          isLeader: false,
          isDrawing: false,
          hasGuessed: false,
        },
        players: [],
      }),
    ).toBeNull();
    expect(
      toAnalyticsEvents({
        ...envelope('e5'),
        type: 'draw.stroke',
        roundId: 'round-1',
        strokeId: 's1',
        color: '#ff0000',
        width: 4,
        tool: 'pen',
        points: [{ x: 1, y: 2 }],
      }),
    ).toBeNull();
  });
});

describe('trackServerEvent', () => {
  beforeEach(() => {
    window.gtag = vi.fn();
    clearSeenEventIds();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    window.gtag = undefined;
    clearSeenEventIds();
  });

  it('dispara o evento mapeado da mensagem do servidor', () => {
    trackServerEvent(roundStarted());

    expect(window.gtag).toHaveBeenCalledWith('event', 'round_started', {
      round_number: 2,
      duration_seconds: 90,
      player_count: 1,
    });
  });

  it('não conta duas vezes o mesmo eventId (replay após reconexão)', () => {
    trackServerEvent(roundStarted('ev-round-started'));
    trackServerEvent(roundStarted('ev-round-started'));
    trackServerEvent(gameStarted('ev-game-started'));

    expect(window.gtag).toHaveBeenCalledTimes(2);
    expect(window.gtag).toHaveBeenCalledWith('event', 'round_started', expect.anything());
    expect(window.gtag).toHaveBeenCalledWith('event', 'game_started', expect.anything());
  });

  it('ignora eventos sem interesse sem tocar no gtag', () => {
    trackServerEvent({ ...envelope('e1'), type: 'pong', serverTime: 0 });

    expect(window.gtag).not.toHaveBeenCalled();
  });
});
