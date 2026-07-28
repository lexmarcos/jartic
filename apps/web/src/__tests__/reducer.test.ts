import { describe, expect, it } from 'vitest';

import type { RoomSnapshot, ServerEvent } from '../services/protocol/events';
import {
  initialRoomState,
  roomReducer,
} from '../services/roomConnection/roomConnection.reducer';

function snapshot(overrides: Partial<RoomSnapshot> = {}): RoomSnapshot {
  return {
    room: {
      id: 'ABC123',
      code: 'ABC123',
      name: 'Sala',
      theme: 'Animais',
      status: 'waiting',
      statusLabel: 'Aguardando jogadores',
      leaderId: 'p1',
      settings: {
        maxPlayers: 8,
        cycles: 2,
        roundDurationSeconds: 90,
        isPublic: true,
        allowJoinInProgress: false,
        language: 'pt-BR',
      },
      roundNumber: 0,
      totalRounds: 0,
    },
    players: [],
    you: { id: 'p1', nickname: 'Suel', isLeader: true, isDrawer: false, hasGuessed: false },
    round: null,
    phaseEndsAt: null,
    serverTime: Date.now(),
    scoreboard: [],
    chat: [],
    strokes: [],
    generationError: null,
    ...overrides,
  };
}

function apply(state = initialRoomState, ...events: ServerEvent[]) {
  return events.reduce(
    (current, event) => roomReducer(current, { type: 'server-event', event }),
    state,
  );
}

const round = {
  id: 'r1',
  number: 1,
  drawerId: 'p2',
  drawerName: 'Jhow',
  phase: 'drawing' as const,
  wordPattern: '_____',
  wordLength: 5,
  prepEndsAt: 1000,
  endsAt: 61000,
  durationSeconds: 60,
  correctCount: 0,
};

describe('roomReducer', () => {
  it('adota o snapshot como fonte de verdade', () => {
    const state = apply(initialRoomState, {
      type: 'room.snapshot',
      eventId: 'e1',
      timestamp: 1,
      snapshot: snapshot(),
    });

    expect(state.snapshot?.room.name).toBe('Sala');
  });

  it('ignora eventos repetidos pelo eventId', () => {
    const message = {
      id: 'm1',
      kind: 'player' as const,
      authorId: 'p2',
      authorName: 'Jhow',
      text: 'oi',
    };
    const event: ServerEvent = {
      type: 'chat.message',
      eventId: 'chat-1',
      timestamp: 1,
      message,
    };

    const state = apply(initialRoomState, event, event, event);
    expect(state.chat).toHaveLength(1);
  });

  it('marca quem acertou e guarda os pontos do palpite', () => {
    const state = apply(
      initialRoomState,
      { type: 'room.snapshot', eventId: 'e1', timestamp: 1, snapshot: snapshot() },
      {
        type: 'guess.result',
        eventId: 'e2',
        timestamp: 2,
        outcome: 'correct',
        points: 780,
        text: '',
      },
    );

    expect(state.guessFeedback).toEqual({ outcome: 'correct', points: 780, at: 2 });
    expect(state.snapshot?.you.hasGuessed).toBe(true);
  });

  it('só guarda a palavra secreta de quem está desenhando', () => {
    const asDrawer = apply(
      initialRoomState,
      {
        type: 'room.snapshot',
        eventId: 'e1',
        timestamp: 1,
        snapshot: snapshot({
          you: {
            id: 'p2',
            nickname: 'Jhow',
            isLeader: false,
            isDrawer: true,
            hasGuessed: false,
          },
        }),
      },
      { type: 'round.secret_word', eventId: 'e2', timestamp: 2, roundId: 'r1', word: 'Tucano' },
    );
    expect(asDrawer.secretWord).toBe('Tucano');

    // Ao acabar a rodada a palavra sai do estado do cliente.
    const afterRound = apply(asDrawer, {
      type: 'round.ended',
      eventId: 'e3',
      timestamp: 3,
      roundId: 'r1',
      reason: 'timeUp',
      word: 'Tucano',
      drawerId: 'p2',
      drawerName: 'Jhow',
      drawerPoints: 100,
      hits: [],
      scoreboard: [],
      nextPhaseEndsAt: 9000,
      serverTime: 3,
    });
    expect(afterRound.secretWord).toBeNull();
    expect(afterRound.snapshot?.room.status).toBe('roundResults');
  });

  it('aplica a dica progressiva na rodada corrente', () => {
    const state = apply(
      initialRoomState,
      {
        type: 'room.snapshot',
        eventId: 'e1',
        timestamp: 1,
        snapshot: snapshot({ round }),
      },
      {
        type: 'round.hint',
        eventId: 'e2',
        timestamp: 2,
        roundId: 'r1',
        wordPattern: 'T____',
      },
      {
        type: 'round.hint',
        eventId: 'e3',
        timestamp: 3,
        roundId: 'outra-rodada',
        wordPattern: 'XXXXX',
      },
    );

    expect(state.snapshot?.round?.wordPattern).toBe('T____');
  });

  it('leva a sala para o pódio no fim da partida', () => {
    const state = apply(
      initialRoomState,
      { type: 'room.snapshot', eventId: 'e1', timestamp: 1, snapshot: snapshot() },
      {
        type: 'game.ended',
        eventId: 'e2',
        timestamp: 2,
        podium: [{ playerId: 'p1', nickname: 'Suel', score: 900, position: 1 }],
        scoreboard: [{ playerId: 'p1', nickname: 'Suel', score: 900, position: 1 }],
        decisionEndsAt: 60000,
        serverTime: 2,
      },
    );

    expect(state.snapshot?.room.status).toBe('gameResults');
    expect(state.snapshot?.phaseEndsAt).toBe(60000);
    expect(state.gameResult?.podium).toHaveLength(1);
  });

  it('registra o encerramento da sala', () => {
    const state = apply(initialRoomState, {
      type: 'room.closed',
      eventId: 'e1',
      timestamp: 1,
      reason: 'decisionTimeout',
      message: 'A sala foi finalizada automaticamente.',
    });

    expect(state.connection).toBe('closed');
    expect(state.closed?.reason).toBe('decisionTimeout');
  });

  it('transfere a liderança e atualiza a visão do próprio jogador', () => {
    const state = apply(
      initialRoomState,
      { type: 'room.snapshot', eventId: 'e1', timestamp: 1, snapshot: snapshot() },
      {
        type: 'leader.changed',
        eventId: 'e2',
        timestamp: 2,
        leaderId: 'p2',
        players: [],
      },
    );

    expect(state.snapshot?.room.leaderId).toBe('p2');
    expect(state.snapshot?.you.isLeader).toBe(false);
  });
});
