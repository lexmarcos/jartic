import { z } from 'zod';

import { nicknameSchema } from '../home/home.schema';

export const createRoomSchema = z.object({
  nickname: nicknameSchema,
  theme: z
    .string()
    .trim()
    .min(3, 'Descreva o tema com pelo menos 3 caracteres.')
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
  roundDurationSeconds: z.coerce
    .number()
    .int()
    .min(30, 'A rodada precisa de pelo menos 30 segundos.')
    .max(180, 'A rodada pode ter no máximo 180 segundos.'),
  isPublic: z.boolean(),
  allowJoinInProgress: z.boolean(),
  language: z.enum(['pt-BR', 'en-US']),
});

export type CreateRoomForm = z.infer<typeof createRoomSchema>;
export type CreateRoomFormInput = {
  nickname: string;
  theme: string;
  maxPlayers: number;
  scoreTarget: number;
  roundDurationSeconds: number;
  isPublic: boolean;
  allowJoinInProgress: boolean;
  language: 'pt-BR' | 'en-US';
};

export const defaultCreateRoomForm: CreateRoomFormInput = {
  nickname: '',
  theme: '',
  maxPlayers: 8,
  scoreTarget: 120,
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
