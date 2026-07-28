import { z } from 'zod';

export const nicknameSchema = z
  .string()
  .trim()
  .min(2, 'O apelido precisa de pelo menos 2 letras.')
  .max(18, 'O apelido pode ter no máximo 18 caracteres.');

export const joinFormSchema = z.object({
  nickname: nicknameSchema,
});

export type JoinForm = z.infer<typeof joinFormSchema>;
