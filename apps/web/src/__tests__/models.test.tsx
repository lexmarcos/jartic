import { act, renderHook } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import { useGameModel } from '../game/game.model';
import { useLobbyModel } from '../lobby/lobby.model';
import { useWordSubmissionModel } from '../wordSubmission/wordSubmission.model';
import type { PublicRound, RoomSnapshot } from '../services/protocol/events';
import { RoomConnectionContext } from '../services/roomConnection/roomConnection.context';
import { initialRoomState } from '../services/roomConnection/roomConnection.reducer';
import type { RoomConnection } from '../services/roomConnection/roomConnection.types';

const round: PublicRound = {
  id: 'r1',
  number: 2,
  drawerId: 'p2',
  drawerName: 'Jhow',
  phase: 'drawing',
  wordPattern: '_ _ _ _',
  wordLength: 6,
  hintCount: 2,
  roundValue: 8,
  endsAt: 61000,
  durationSeconds: 60,
  correctCount: 0,
};

function snapshot(overrides: Partial<RoomSnapshot> = {}): RoomSnapshot {
  return {
    room: {
      id: 'ABC123',
      code: 'ABC123',
      name: 'Sala',
      theme: 'Animais',
      status: 'playing',
      statusLabel: 'Partida em andamento',
      leaderId: 'p1',
      settings: {
        gameMode: 'classic',
        custom: { maxWordsPerPlayer: 3, wordSubmissionDurationSeconds: 60 },
        maxPlayers: 8,
        scoreTarget: 120,
        roundDurationSeconds: 60,
        isPublic: true,
        allowJoinInProgress: false,
        language: 'pt-BR',
      },
      roundNumber: 2,
      winnerIds: [],
    },
    players: [],
    you: { id: 'p1', nickname: 'Suel', isLeader: true, isDrawer: false, hasGuessed: false },
    round,
    phaseEndsAt: null,
    serverTime: Date.now(),
    scoreboard: [],
    chat: [],
    strokes: [],
    generationError: null,
    ...overrides,
  };
}

function wrapperFor(connection: Partial<RoomConnection>) {
  const value: RoomConnection = {
    ...initialRoomState,
    roomId: 'ABC123',
    send: vi.fn(),
    subscribeToDrawing: () => () => undefined,
    dismissError: vi.fn(),
    dismissNotice: vi.fn(),
    retry: vi.fn(),
    ...connection,
  };

  const Wrapper = ({ children }: { children: React.ReactNode }) => (
    <MemoryRouter>
      <RoomConnectionContext.Provider value={value}>{children}</RoomConnectionContext.Provider>
    </MemoryRouter>
  );

  return { Wrapper, value };
}

describe('useGameModel', () => {
  it('mostra a máscara para quem adivinha e a palavra para quem desenha', () => {
    const guesser = wrapperFor({ snapshot: snapshot(), secretWord: null });
    const asGuesser = renderHook(() => useGameModel(), { wrapper: guesser.Wrapper });
    expect(asGuesser.result.current.wordDisplay).toBe('');
    expect(asGuesser.result.current.hintDisplay).toBe('_ _ _ _');

    const drawer = wrapperFor({
      snapshot: snapshot({
        you: { id: 'p2', nickname: 'Jhow', isLeader: false, isDrawer: true, hasGuessed: false },
      }),
      secretWord: 'Tucano',
    });
    const asDrawer = renderHook(() => useGameModel(), { wrapper: drawer.Wrapper });
    expect(asDrawer.result.current.wordDisplay).toBe('Tucano');
  });

  it('libera palpites só para quem pode adivinhar', () => {
    const guesser = renderHook(() => useGameModel(), {
      wrapper: wrapperFor({ snapshot: snapshot() }).Wrapper,
    });
    expect(guesser.result.current.canGuess).toBe(true);

    const drawer = renderHook(() => useGameModel(), {
      wrapper: wrapperFor({
        snapshot: snapshot({
          you: {
            id: 'p2',
            nickname: 'Jhow',
            isLeader: false,
            isDrawer: true,
            hasGuessed: false,
          },
        }),
      }).Wrapper,
    });
    expect(drawer.result.current.canGuess).toBe(false);

    const alreadyCorrect = renderHook(() => useGameModel(), {
      wrapper: wrapperFor({
        snapshot: snapshot({
          you: {
            id: 'p1',
            nickname: 'Suel',
            isLeader: true,
            isDrawer: false,
            hasGuessed: true,
          },
        }),
      }).Wrapper,
    });
    expect(alreadyCorrect.result.current.canGuess).toBe(false);

    const choosing = renderHook(() => useGameModel(), {
      wrapper: wrapperFor({
        snapshot: snapshot({
          round: {
            ...round,
            phase: 'choosing',
            wordPattern: undefined,
            wordLength: undefined,
            endsAt: undefined,
            choiceEndsAt: 10_000,
          },
        }),
      }).Wrapper,
    });
    expect(choosing.result.current.canGuess).toBe(false);
  });

  it('envia a escolha e a solicitação de dica com a rodada atual', () => {
    const drawing = wrapperFor({
      snapshot: snapshot({
        you: {
          id: 'p2',
          nickname: 'Jhow',
          isLeader: false,
          isDrawer: true,
          hasGuessed: false,
        },
      }),
      secretWord: 'Tucano',
      maxHints: 3,
    });
    const asDrawer = renderHook(() => useGameModel(), { wrapper: drawing.Wrapper });
    expect(asDrawer.result.current.canRequestHint).toBe(true);
    asDrawer.result.current.handleRequestHint();
    expect(drawing.value.send).toHaveBeenCalledWith({ type: 'request_hint', roundId: 'r1' });

    const choosingRound: PublicRound = {
      ...round,
      phase: 'choosing',
      wordPattern: undefined,
      wordLength: undefined,
      hintCount: undefined,
      roundValue: undefined,
      endsAt: undefined,
      choiceEndsAt: 10_000,
    };
    const choosing = wrapperFor({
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
      wordChoices: {
        type: 'round.word_choices',
        eventId: 'choices',
        timestamp: 1,
        roundId: 'r1',
        choices: ['Tucano', 'Arara'],
        choiceEndsAt: 10_000,
      },
    });
    const choosingModel = renderHook(() => useGameModel(), { wrapper: choosing.Wrapper });
    expect(choosingModel.result.current.wordChoices).toEqual(['Tucano', 'Arara']);
    choosingModel.result.current.handleChooseWord(1);
    expect(choosing.value.send).toHaveBeenCalledWith({
      type: 'choose_word',
      roundId: 'r1',
      choiceIndex: 1,
    });
  });

  it('envia a escolha de cor uma única vez para a rodada atual', () => {
    const choosingRound: PublicRound = {
      ...round,
      phase: 'choosing',
      wordPattern: undefined,
      wordLength: undefined,
      hintCount: undefined,
      roundValue: undefined,
      endsAt: undefined,
      choiceEndsAt: 10_000,
    };
    const connection = wrapperFor({
      connection: 'open',
      snapshot: snapshot({
        room: {
          ...snapshot().room,
          settings: { ...snapshot().room.settings, gameMode: 'colors' },
        },
        you: {
          id: 'p2',
          nickname: 'Jhow',
          isLeader: false,
          isDrawer: true,
          hasGuessed: false,
        },
        round: choosingRound,
      }),
      colorChoices: {
        type: 'round.color_choices',
        eventId: 'color-choices',
        timestamp: 1,
        roundId: 'r1',
        choices: ['red', 'yellow'],
        selectionEndsAt: 10_000,
      },
    });
    const model = renderHook(() => useGameModel(), { wrapper: connection.Wrapper });

    expect(model.result.current.colorChoices).toEqual(['red', 'yellow']);
    act(() => {
      model.result.current.handleChooseTargetColor(1);
      model.result.current.handleChooseTargetColor(0);
    });

    expect(connection.value.send).toHaveBeenCalledTimes(1);
    expect(connection.value.send).toHaveBeenCalledWith({
      type: 'choose_target_color',
      roundId: 'r1',
      choiceIndex: 1,
    });
    expect(model.result.current.isSubmittingColorChoice).toBe(true);
  });

  it('escolhe o prazo certo para o cronômetro em cada fase', () => {
    const drawing = renderHook(() => useGameModel(), {
      wrapper: wrapperFor({ snapshot: snapshot() }).Wrapper,
    });
    expect(drawing.result.current.timer).toEqual({
      endsAt: 61000,
      total: 60,
      label: 'Tempo restante',
    });

    const results = renderHook(() => useGameModel(), {
      wrapper: wrapperFor({
        snapshot: snapshot({
          room: { ...snapshot().room, status: 'roundResults' },
          round: null,
          phaseEndsAt: 99000,
        }),
      }).Wrapper,
    });
    expect(results.result.current.timer.endsAt).toBe(99000);
    expect(results.result.current.timer.label).toBe('Próxima rodada em');

    const starting = renderHook(() => useGameModel(), {
      wrapper: wrapperFor({
        snapshot: snapshot({
          round: {
            ...round,
            phase: 'starting',
            endsAt: undefined,
            choiceEndsAt: 12_000,
          },
        }),
      }).Wrapper,
    });
    expect(starting.result.current.timer).toEqual({
      endsAt: 12_000,
      total: 10,
      label: 'Rodada começa em',
    });
  });

  it('envia palpite durante a rodada e conversa fora dela', () => {
    const guesser = wrapperFor({ snapshot: snapshot() });
    const asGuesser = renderHook(() => useGameModel(), { wrapper: guesser.Wrapper });
    asGuesser.result.current.handleSendMessage('tucano');
    expect(guesser.value.send).toHaveBeenCalledWith({ type: 'submit_guess', text: 'tucano' });

    const drawer = wrapperFor({
      snapshot: snapshot({
        you: { id: 'p2', nickname: 'Jhow', isLeader: false, isDrawer: true, hasGuessed: false },
      }),
    });
    const asDrawer = renderHook(() => useGameModel(), { wrapper: drawer.Wrapper });
    asDrawer.result.current.handleSendMessage('boa sorte');
    expect(drawer.value.send).toHaveBeenCalledWith({
      type: 'chat_message',
      text: 'boa sorte',
    });
  });
});

describe('useLobbyModel', () => {
  const player = (id: string, connected: boolean) => ({
    id,
    nickname: id,
    score: 0,
    roundScore: 0,
    connected,
    isLeader: id === 'p1',
    isDrawing: false,
    hasGuessed: false,
  });

  it('exige dois jogadores conectados para liberar o início', () => {
    const alone = renderHook(() => useLobbyModel(), {
      wrapper: wrapperFor({
        snapshot: snapshot({
          room: { ...snapshot().room, status: 'waiting' },
          players: [player('p1', true), player('p2', false)],
        }),
      }).Wrapper,
    });

    expect(alone.result.current.canStart).toBe(false);
    expect(alone.result.current.startHint).toMatch(/pelo menos 2 jogadores/);

    const ready = renderHook(() => useLobbyModel(), {
      wrapper: wrapperFor({
        snapshot: snapshot({
          room: { ...snapshot().room, status: 'waiting' },
          players: [player('p1', true), player('p2', true)],
        }),
      }).Wrapper,
    });

    expect(ready.result.current.canStart).toBe(true);
    expect(ready.result.current.startHint).toBeNull();
  });

  it('não deixa quem não é líder começar a partida', () => {
    const guest = renderHook(() => useLobbyModel(), {
      wrapper: wrapperFor({
        snapshot: snapshot({
          room: { ...snapshot().room, status: 'waiting' },
          players: [player('p1', true), player('p2', true)],
          you: {
            id: 'p2',
            nickname: 'Jhow',
            isLeader: false,
            isDrawer: false,
            hasGuessed: false,
          },
        }),
      }).Wrapper,
    });

    expect(guest.result.current.canStart).toBe(false);
    expect(guest.result.current.startHint).toMatch(/Só o líder/);
  });

  it('mantém o botão travado enquanto a IA prepara as palavras', () => {
    const preparing = renderHook(() => useLobbyModel(), {
      wrapper: wrapperFor({
        snapshot: snapshot({
          room: { ...snapshot().room, status: 'generatingWords' },
          players: [player('p1', true), player('p2', true)],
        }),
      }).Wrapper,
    });

    expect(preparing.result.current.isPreparing).toBe(true);
    expect(preparing.result.current.canStart).toBe(false);
  });
});

describe('useWordSubmissionModel', () => {
  it('envia o último rascunho junto do bloqueio da lista', () => {
    const roomSnapshot = snapshot({
      room: {
        ...snapshot().room,
        status: 'wordSubmission',
        settings: {
          ...snapshot().room.settings,
          gameMode: 'custom',
          custom: { maxWordsPerPlayer: 3, wordSubmissionDurationSeconds: 60 },
        },
      },
      wordSubmission: {
        endsAt: Date.now() + 60_000,
        maxWordsPerPlayer: 3,
        players: [
          {
            playerId: 'p1',
            nickname: 'Suel',
            status: 'choosingWords',
            wordCount: 1,
          },
        ],
        yourWords: ['Aldia'],
      },
    });
    const connection = wrapperFor({ snapshot: roomSnapshot, connection: 'open' });
    const model = renderHook(() => useWordSubmissionModel(), {
      wrapper: connection.Wrapper,
    });

    act(() => model.result.current.handleReady());

    expect(connection.value.send).toHaveBeenCalledWith({
      type: 'set_preparation_ready',
      words: ['Aldia', '', ''],
    });
    expect(model.result.current.isSubmittingReady).toBe(true);
  });
});
