import { describe, expect, it } from 'vitest';

import { createRoomSchema, roomNameFor } from '../createRoom/createRoom.schema';
import { newThemeSchema } from '../continueRoomModal/continueRoomModal.schema';
import { chatInputSchema } from '../gameChat/gameChat.schema';
import { nicknameSchema } from '../home/home.schema';
import { parseServerEvent } from '../services/protocol/events';

describe('schemas de entrada', () => {
  it('aceita apelidos válidos e recusa os curtos demais', () => {
    expect(nicknameSchema.safeParse('Suel').success).toBe(true);
    expect(nicknameSchema.safeParse('  Suel  ').data).toBe('Suel');
    expect(nicknameSchema.safeParse('a').success).toBe(false);
    expect(nicknameSchema.safeParse('a'.repeat(19)).success).toBe(false);
  });

  it('exige um tema na criação da sala', () => {
    const base = {
      nickname: 'Suel',
      gameMode: 'classic' as const,
      theme: 'Bosses de Dark Souls 2',
      maxPlayers: 8,
      scoreTarget: 120,
      maxWordsPerPlayer: 3,
      roundDurationSeconds: 90,
      isPublic: true,
      allowJoinInProgress: false,
      language: 'pt-BR' as const,
    };

    expect(createRoomSchema.safeParse(base).success).toBe(true);
    expect(createRoomSchema.safeParse({ ...base, theme: '  ' }).success).toBe(false);
    expect(createRoomSchema.safeParse({ ...base, nickname: 'a' }).success).toBe(false);
  });

  it('usa Cores como assunto fixo sem exigir tema no modo Cores', () => {
    const result = createRoomSchema.safeParse({
      nickname: 'Suel',
      gameMode: 'colors',
      theme: '  ',
      maxPlayers: 8,
      scoreTarget: 120,
      maxWordsPerPlayer: 3,
      roundDurationSeconds: 90,
      isPublic: true,
      allowJoinInProgress: false,
      language: 'pt-BR',
    });

    expect(result.success).toBe(true);
    expect(result.data?.theme).toBe('Cores');
  });

  it('deriva o nome da sala a partir do apelido', () => {
    expect(roomNameFor('  Suelzito ')).toBe('Sala do Suelzito');
  });

  it('mantém a duração da rodada dentro dos limites do servidor', () => {
    const base = {
      nickname: 'Suel',
      gameMode: 'classic' as const,
      theme: 'Animais',
      maxPlayers: 8,
      scoreTarget: 120,
      maxWordsPerPlayer: 3,
      isPublic: true,
      allowJoinInProgress: false,
      language: 'pt-BR' as const,
    };

    expect(createRoomSchema.safeParse({ ...base, roundDurationSeconds: 10 }).success).toBe(
      false,
    );
    expect(createRoomSchema.safeParse({ ...base, roundDurationSeconds: 240 }).success).toBe(
      false,
    );
    expect(createRoomSchema.safeParse({ ...base, roundDurationSeconds: 90 }).success).toBe(
      true,
    );
  });

  it('mantém a meta de pontos entre 30 e 500', () => {
    const base = {
      nickname: 'Suel',
      gameMode: 'classic' as const,
      theme: 'Animais',
      maxPlayers: 8,
      maxWordsPerPlayer: 3,
      roundDurationSeconds: 90,
      isPublic: true,
      allowJoinInProgress: false,
      language: 'pt-BR' as const,
    };

    expect(createRoomSchema.safeParse({ ...base, scoreTarget: 29 }).success).toBe(false);
    expect(createRoomSchema.safeParse({ ...base, scoreTarget: 120 }).success).toBe(true);
    expect(createRoomSchema.safeParse({ ...base, scoreTarget: 501 }).success).toBe(false);
  });

  it('aceita Clássico, Custom e Cores e limita as palavras', () => {
    const base = {
      nickname: 'Suel',
      theme: 'Bosses de Dark Souls 2',
      maxPlayers: 8,
      scoreTarget: 120,
      roundDurationSeconds: 90,
      isPublic: true,
      allowJoinInProgress: false,
      language: 'pt-BR' as const,
    };

    expect(
      createRoomSchema.safeParse({
        ...base,
        gameMode: 'classic',
        maxWordsPerPlayer: 3,
      }).success,
    ).toBe(true);
    expect(
      createRoomSchema.safeParse({
        ...base,
        gameMode: 'colors',
        maxWordsPerPlayer: 3,
      }).success,
    ).toBe(true);
    expect(
      createRoomSchema.safeParse({
        ...base,
        gameMode: 'custom',
        maxWordsPerPlayer: 10,
      }).success,
    ).toBe(true);
    expect(
      createRoomSchema.safeParse({
        ...base,
        gameMode: 'custom',
        maxWordsPerPlayer: 11,
      }).success,
    ).toBe(false);
  });

  it('valida o tema novo do modal de continuação', () => {
    expect(newThemeSchema.safeParse('Filmes de terror').success).toBe(true);
    expect(newThemeSchema.safeParse('  ').success).toBe(false);
  });

  it('limita o tamanho das mensagens de chat', () => {
    expect(chatInputSchema.safeParse('oi').success).toBe(true);
    expect(chatInputSchema.safeParse('   ').success).toBe(false);
    expect(chatInputSchema.safeParse('x'.repeat(201)).success).toBe(false);
  });
});

describe('protocolo do servidor', () => {
  it('decodifica um evento conhecido', () => {
    const event = parseServerEvent(
      JSON.stringify({
        type: 'chat.message',
        eventId: 'e1',
        timestamp: 1,
        roomId: 'ABC123',
        message: {
          id: 'm1',
          kind: 'system',
          authorId: null,
          authorName: null,
          text: 'Olá',
        },
      }),
    );

    expect(event?.type).toBe('chat.message');
  });

  it('descarta payloads inválidos em vez de quebrar', () => {
    expect(parseServerEvent('não é json')).toBeNull();
    expect(parseServerEvent(JSON.stringify({ type: 'inexistente' }))).toBeNull();
    expect(
      parseServerEvent(JSON.stringify({ type: 'chat.message', eventId: 'e', timestamp: 1 })),
    ).toBeNull();
  });

  it('aceita as novas formas do quadro compartilhado', () => {
    const event = parseServerEvent(
      JSON.stringify({
        type: 'draw.stroke',
        eventId: 'e2',
        timestamp: 1,
        roundId: 'r1',
        strokeId: 's1',
        color: '#ff7a18',
        width: 6,
        tool: 'rectangleFilled',
        points: [
          { x: 0.1, y: 0.1 },
          { x: 0.5, y: 0.5 },
        ],
      }),
    );

    expect(event?.type).toBe('draw.stroke');
    if (event?.type === 'draw.stroke') {
      expect(event.tool).toBe('rectangleFilled');
    }
  });

  it('decodifica opções privadas e dicas manuais', () => {
    const choices = parseServerEvent(
      JSON.stringify({
        type: 'round.word_choices',
        eventId: 'e3',
        timestamp: 1,
        roundId: 'r1',
        choices: ['Tucano', 'Arara'],
        choiceEndsAt: 10_000,
      }),
    );
    expect(choices?.type).toBe('round.word_choices');

    const hint = parseServerEvent(
      JSON.stringify({
        type: 'round.hint',
        eventId: 'e4',
        timestamp: 2,
        roundId: 'r1',
        hintNumber: 1,
        revealed: '6 letras',
        wordLength: 6,
        roundValue: 9,
      }),
    );
    expect(hint?.type).toBe('round.hint');
  });

  it('decodifica seleção e paleta privadas do modo Cores', () => {
    const choices = parseServerEvent(
      JSON.stringify({
        type: 'round.color_choices',
        eventId: 'colors-1',
        timestamp: 1,
        roundId: 'r1',
        choices: ['red', 'yellow'],
        selectionEndsAt: 10_000,
      }),
    );
    expect(choices?.type).toBe('round.color_choices');

    const palette = parseServerEvent(
      JSON.stringify({
        type: 'round.color_palette',
        eventId: 'colors-2',
        timestamp: 2,
        roundId: 'r1',
        selectedTargetColor: 'red',
        allowedDrawingColor: 'purple',
        palette: ['#E9D5FF', '#C084FC', '#A855F7', '#7E22CE', '#581C87'],
        autoSelected: false,
      }),
    );
    expect(palette?.type).toBe('round.color_palette');

    const malformed = parseServerEvent(
      JSON.stringify({
        type: 'round.color_palette',
        eventId: 'colors-3',
        timestamp: 3,
        roundId: 'r1',
        selectedTargetColor: 'red',
        allowedDrawingColor: 'purple',
        palette: ['#E9D5FF'],
        autoSelected: false,
      }),
    );
    expect(malformed).toBeNull();
  });

  it('aceita a prévia Custom como fase oficial da rodada', () => {
    const preview = parseServerEvent(
      JSON.stringify({
        type: 'round.started',
        eventId: 'preview',
        timestamp: 1,
        serverTime: 1,
        round: {
          id: 'r1',
          number: 1,
          drawerId: 'p1',
          drawerName: 'Suel',
          phase: 'starting',
          choiceEndsAt: 10_000,
          durationSeconds: 60,
          correctCount: 0,
        },
        players: [],
      }),
    );

    expect(preview?.type).toBe('round.started');
    if (preview?.type === 'round.started') {
      expect(preview.round.phase).toBe('starting');
      expect(preview.round).not.toHaveProperty('word');
    }
  });

  it('decodifica preparação e votação sem aceitar listas públicas de palavras', () => {
    const preparation = parseServerEvent(
      JSON.stringify({
        type: 'word_submission.updated',
        eventId: 'e5',
        timestamp: 3,
        serverTime: 3,
        players: [
          {
            playerId: 'p1',
            nickname: 'Suel',
            status: 'ready',
            wordCount: 2,
          },
        ],
      }),
    );
    expect(preparation?.type).toBe('word_submission.updated');

    const invalidLeak = parseServerEvent(
      JSON.stringify({
        type: 'topic_vote.updated',
        eventId: 'e6',
        timestamp: 4,
        serverTime: 4,
        vote: { words: ['Aldia', 'Vendrick'] },
      }),
    );
    expect(invalidLeak).toBeNull();
  });
});
