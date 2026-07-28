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
  cycles: z.coerce.number().int().min(1, 'Pelo menos 1 ciclo.').max(6, 'No máximo 6 ciclos.'),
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
  cycles: number;
  roundDurationSeconds: number;
  isPublic: boolean;
  allowJoinInProgress: boolean;
  language: 'pt-BR' | 'en-US';
};

export const defaultCreateRoomForm: CreateRoomFormInput = {
  nickname: '',
  theme: '',
  maxPlayers: 8,
  cycles: 2,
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
