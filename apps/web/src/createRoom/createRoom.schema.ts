import { z } from 'zod';

import { nicknameSchema } from '../home/home.schema';
import type { GameMode } from '../services/protocol/events';

export const createRoomSchema = z
  .object({
    nickname: nicknameSchema,
    gameMode: z.enum(['classic', 'custom', 'colors']),
    theme: z
      .string()
      .trim()
      .max(120, 'O tema pode ter no máximo 120 caracteres.'),
    maxPlayers: z.coerce
      .number()
      .int()
      .min(2, 'A sala precisa aceitar pelo menos 2 jogadores.')
      .max(12, 'O limite é de 12 jogadores.'),
    scoreTarget: z.coerce
      .number()
      .int()
      .min(30, 'A meta mínima é 30 pontos.')
      .max(500, 'A meta máxima é 500 pontos.'),
    maxWordsPerPlayer: z.coerce
      .number()
      .int()
      .min(1, 'Cadastre pelo menos 1 campo de palavra.')
      .max(10, 'O limite é de 10 palavras por jogador.'),
    roundDurationSeconds: z.coerce
      .number()
      .int()
      .min(30, 'A rodada precisa de pelo menos 30 segundos.')
      .max(180, 'A rodada pode ter no máximo 180 segundos.'),
    isPublic: z.boolean(),
    allowJoinInProgress: z.boolean(),
    language: z.enum(['pt-BR', 'en-US']),
  })
  .superRefine((form, context) => {
    if (form.gameMode !== 'colors' && form.theme.length < 3) {
      context.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Descreva o tema com pelo menos 3 caracteres.',
        path: ['theme'],
      });
    }
  })
  .transform((form) => ({
    ...form,
    theme: form.gameMode === 'colors' ? 'Cores' : form.theme,
  }));

export type CreateRoomForm = z.infer<typeof createRoomSchema>;
export type CreateRoomFormInput = {
  nickname: string;
  gameMode: GameMode;
  theme: string;
  maxPlayers: number;
  scoreTarget: number;
  maxWordsPerPlayer: number;
  roundDurationSeconds: number;
  isPublic: boolean;
  allowJoinInProgress: boolean;
  language: 'pt-BR' | 'en-US';
};

export const defaultCreateRoomForm: CreateRoomFormInput = {
  nickname: '',
  gameMode: 'classic',
  theme: '',
  maxPlayers: 8,
  scoreTarget: 120,
  maxWordsPerPlayer: 3,
  roundDurationSeconds: 90,
  isPublic: true,
  allowJoinInProgress: false,
  language: 'pt-BR',
};

export type CreateRoomErrors = Partial<Record<keyof CreateRoomFormInput, string>>;

/** O nome exibido na listagem é derivado do apelido de quem criou a sala. */
export function roomNameFor(nickname: string): string {
  return `Sala do ${nickname.trim()}`;
}
