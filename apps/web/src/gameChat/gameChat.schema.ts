import { z } from 'zod';

/** O servidor também valida; aqui evitamos enviar lixo à toa. */
export const chatInputSchema = z
  .string()
  .trim()
  .min(1, 'Escreva alguma coisa.')
  .max(200, 'A mensagem pode ter no máximo 200 caracteres.');
