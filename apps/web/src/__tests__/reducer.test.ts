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
        gameMode: 'classic',
        custom: { maxWordsPerPlayer: 3, wordSubmissionDurationSeconds: 60 },
        maxPlayers: 8,
        scoreTarget: 120,
        roundDurationSeconds: 90,
        isPublic: true,
        allowJoinInProgress: false,
        language: 'pt-BR',
      },
      roundNumber: 0,
      winnerIds: [],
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
          round: { ...round, drawerId: 'p2' },
        }),
      },
      {
        type: 'round.secret_word',
        eventId: 'e2',
        timestamp: 2,
        roundId: 'r1',
        word: 'Tucano',
        maxHints: 3,
      },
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
        hintNumber: 2,
        revealed: 'T____',
        wordPattern: 'T____',
        roundValue: 8,
      },
      {
        type: 'round.hint',
        eventId: 'e3',
        timestamp: 3,
        roundId: 'outra-rodada',
        hintNumber: 2,
        revealed: 'XXXXX',
        wordPattern: 'XXXXX',
        roundValue: 8,
      },
    );

    expect(state.snapshot?.round?.wordPattern).toBe('T____');
  });

  it('atualiza a quantidade de acertos que bloqueia novas dicas', () => {
    const players = [
      {
        id: 'p1',
        nickname: 'Suel',
        score: 10,
        roundScore: 10,
        connected: true,
        isLeader: true,
        isDrawing: false,
        hasGuessed: true,
      },
      {
        id: 'p2',
        nickname: 'Jhow',
        score: 11,
        roundScore: 11,
        connected: true,
        isLeader: false,
        isDrawing: true,
        hasGuessed: false,
      },
    ];
    const state = apply(
      initialRoomState,
      {
        type: 'room.snapshot',
        eventId: 'e1',
        timestamp: 1,
        snapshot: snapshot({ round }),
      },
      {
        type: 'score.updated',
        eventId: 'e2',
        timestamp: 2,
        players,
        scoreboard: [],
      },
    );

    expect(state.snapshot?.round?.correctCount).toBe(1);
  });

  it('leva a sala para o pódio no fim da partida', () => {
    const state = apply(
      initialRoomState,
      { type: 'room.snapshot', eventId: 'e1', timestamp: 1, snapshot: snapshot() },
      {
        type: 'game.ended',
        eventId: 'e2',
        timestamp: 2,
        winnerId: 'p1',
        winnerIds: ['p1'],
        podium: [{ playerId: 'p1', nickname: 'Suel', score: 900, position: 1 }],
        scoreboard: [{ playerId: 'p1', nickname: 'Suel', score: 900, position: 1 }],
        decisionEndsAt: 60000,
        serverTime: 2,
      },
    );

    expect(state.snapshot?.room.status).toBe('gameResults');
    expect(state.snapshot?.phaseEndsAt).toBe(60000);
    expect(state.gameResult?.podium).toHaveLength(1);
    expect(state.gameResult?.winnerId).toBe('p1');
  });

  it('acompanha a preparação oficial e remove as palavras no início', () => {
    const submission = {
      endsAt: 60_000,
      maxWordsPerPlayer: 3,
      players: [
        {
          playerId: 'p1',
          nickname: 'Suel',
          status: 'choosingWords' as const,
          wordCount: 1,
        },
      ],
      yourWords: ['Aldia'],
    };
    const preparing = apply(
      initialRoomState,
      { type: 'room.snapshot', eventId: 'p0', timestamp: 1, snapshot: snapshot() },
      {
        type: 'word_submission.started',
        eventId: 'p1',
        timestamp: 2,
        submission,
        serverTime: 2,
      },
    );
    expect(preparing.snapshot?.room.status).toBe('wordSubmission');
    expect(preparing.snapshot?.wordSubmission?.yourWords).toEqual(['Aldia']);

    const started = apply(preparing, {
      type: 'game.started',
      eventId: 'p2',
      timestamp: 3,
      scoreTarget: 120,
      serverTime: 3,
    });
    expect(started.snapshot?.wordSubmission).toBeUndefined();
  });

  it('sincroniza votos e aceita correção para placar negativo', () => {
    const customSnapshot = snapshot({
      room: {
        ...snapshot().room,
        status: 'topicVote',
        settings: { ...snapshot().room.settings, gameMode: 'custom' },
      },
    });
    const vote = {
      roundId: 'r1',
      accusedPlayerId: 'p1',
      accusedPlayerName: 'Suel',
      word: 'Aldia',
      drawerPoints: 8,
      hits: [],
      reportCount: 2,
      responseCount: 2,
      eligibleVoterCount: 3,
      requiredReports: 2,
      respondedPlayerIds: ['p1', 'p2'],
      endsAt: 8_000,
    };
    const voting = apply(
      initialRoomState,
      { type: 'room.snapshot', eventId: 'v0', timestamp: 1, snapshot: customSnapshot },
      {
        type: 'topic_vote.started',
        eventId: 'v1',
        timestamp: 2,
        vote,
        serverTime: 2,
      },
      {
        type: 'score.corrected',
        eventId: 'v2',
        timestamp: 3,
        roundId: 'r1',
        drawerId: 'p1',
        drawerName: 'Suel',
        removedPoints: 8,
        penaltyPoints: 10,
        resultingScore: -10,
        scoreboard: [{ playerId: 'p1', nickname: 'Suel', score: -10, position: 1 }],
        players: [
          {
            id: 'p1',
            nickname: 'Suel',
            score: -10,
            roundScore: -10,
            connected: true,
            isLeader: true,
            isDrawing: false,
            hasGuessed: false,
          },
        ],
      },
    );

    expect(voting.snapshot?.topicVote?.reportCount).toBe(2);
    expect(voting.snapshot?.scoreboard[0].score).toBe(-10);
    expect(voting.notice).toMatch(/penalidade de 10/);
  });

  it('guarda opções somente para o desenhista da rodada de escolha', () => {
    const choosingRound = {
      ...round,
      phase: 'choosing' as const,
      wordPattern: undefined,
      wordLength: undefined,
      endsAt: undefined,
      choiceEndsAt: 10_000,
    };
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
          round: choosingRound,
        }),
      },
      {
        type: 'round.word_choices',
        eventId: 'e2',
        timestamp: 2,
        roundId: 'r1',
        choices: ['Tucano', 'Arara'],
        choiceEndsAt: 10_000,
      },
    );
    expect(asDrawer.wordChoices?.choices).toEqual(['Tucano', 'Arara']);

    const asGuesser = apply(
      initialRoomState,
      {
        type: 'room.snapshot',
        eventId: 'g1',
        timestamp: 1,
        snapshot: snapshot({ round: choosingRound }),
      },
      {
        type: 'round.word_choices',
        eventId: 'g2',
        timestamp: 2,
        roundId: 'r1',
        choices: ['Tucano', 'Arara'],
        choiceEndsAt: 10_000,
      },
    );
    expect(asGuesser.wordChoices).toBeNull();
  });

  it('mantém opções e paleta de Cores somente no estado privado do desenhista', () => {
    const colorsRoom = {
      ...snapshot().room,
      status: 'playing' as const,
      settings: { ...snapshot().room.settings, gameMode: 'colors' as const },
    };
    const choosingRound = {
      ...round,
      phase: 'choosing' as const,
      wordPattern: undefined,
      wordLength: undefined,
      endsAt: undefined,
      choiceEndsAt: 10_000,
    };
    const drawerSnapshot = snapshot({
      room: colorsRoom,
      you: {
        id: 'p2',
        nickname: 'Jhow',
        isLeader: false,
        isDrawer: true,
        hasGuessed: false,
      },
      round: choosingRound,
    });
    const choosing = apply(
      initialRoomState,
      {
        type: 'room.snapshot',
        eventId: 'colors-snapshot',
        timestamp: 1,
        snapshot: drawerSnapshot,
      },
      {
        type: 'round.color_choices',
        eventId: 'colors-choices',
        timestamp: 2,
        roundId: 'r1',
        choices: ['red', 'yellow'],
        selectionEndsAt: 10_000,
      },
    );
    expect(choosing.colorChoices?.choices).toEqual(['red', 'yellow']);
    expect(choosing.colorPalette).toBeNull();

    const drawing = apply(
      choosing,
      {
        type: 'round.started',
        eventId: 'colors-started',
        timestamp: 3,
        serverTime: 3,
        round: {
          ...round,
          wordPattern: undefined,
          wordLength: undefined,
        },
        players: [],
      },
      {
        type: 'round.color_palette',
        eventId: 'colors-palette',
        timestamp: 4,
        roundId: 'r1',
        selectedTargetColor: 'red',
        allowedDrawingColor: 'purple',
        palette: ['#E9D5FF', '#C084FC', '#A855F7', '#7E22CE', '#581C87'],
        autoSelected: false,
      },
    );
    expect(drawing.colorChoices).toBeNull();
    expect(drawing.colorPalette?.selectedTargetColor).toBe('red');

    const ended = apply(drawing, {
      type: 'round.ended',
      eventId: 'colors-ended',
      timestamp: 5,
      roundId: 'r1',
      reason: 'timeUp',
      word: 'Vermelho',
      drawerId: 'p2',
      drawerName: 'Jhow',
      drawerPoints: 0,
      hits: [],
      scoreboard: [],
      nextPhaseEndsAt: 9_000,
      serverTime: 5,
      targetColor: 'red',
      allowedDrawingColor: 'purple',
    });
    expect(ended.colorChoices).toBeNull();
    expect(ended.colorPalette).toBeNull();
    expect(ended.roundResult?.targetColor).toBe('red');

    const guesser = apply(
      initialRoomState,
      {
        type: 'room.snapshot',
        eventId: 'colors-guesser-snapshot',
        timestamp: 1,
        snapshot: snapshot({ room: colorsRoom, round: choosingRound }),
      },
      {
        type: 'round.color_choices',
        eventId: 'colors-guesser-options',
        timestamp: 2,
        roundId: 'r1',
        choices: ['red', 'yellow'],
        selectionEndsAt: 10_000,
      },
    );
    expect(guesser.colorChoices).toBeNull();
  });

  it('guarda a palavra privada durante a prévia Custom', () => {
    const previewRound = {
      ...round,
      phase: 'starting' as const,
      wordPattern: undefined,
      wordLength: undefined,
      endsAt: undefined,
      choiceEndsAt: 10_000,
    };
    const state = apply(
      initialRoomState,
      {
        type: 'room.snapshot',
        eventId: 'preview-snapshot',
        timestamp: 1,
        snapshot: snapshot({
          you: {
            id: 'p2',
            nickname: 'Jhow',
            isLeader: false,
            isDrawer: true,
            hasGuessed: false,
          },
          round: previewRound,
        }),
      },
      {
        type: 'round.secret_word',
        eventId: 'preview-word',
        timestamp: 2,
        roundId: 'r1',
        word: 'Aldia',
        maxHints: 3,
      },
    );

    expect(state.secretWord).toBe('Aldia');
    expect(state.snapshot?.round?.phase).toBe('starting');
  });

  it('remove informações privadas e cria aviso quando a escolha expira', () => {
    const state = apply(
      {
        ...initialRoomState,
        secretWord: 'Segredo',
        maxHints: 3,
      },
      {
        type: 'room.snapshot',
        eventId: 'e1',
        timestamp: 1,
        snapshot: snapshot({ round: { ...round, phase: 'choosing', choiceEndsAt: 10_000 } }),
      },
      {
        type: 'round.skipped',
        eventId: 'e2',
        timestamp: 2,
        roundId: 'r1',
        drawerId: 'p2',
        drawerName: 'Jhow',
        serverTime: 2,
      },
    );

    expect(state.snapshot?.round).toBeNull();
    expect(state.secretWord).toBeNull();
    expect(state.notice).toMatch(/Jhow perdeu a vez/);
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
