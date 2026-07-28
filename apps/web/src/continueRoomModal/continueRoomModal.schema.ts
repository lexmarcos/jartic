import { z } from 'zod';

export const newThemeSchema = z
  .string()
  .trim()
  .min(3, 'Descreva o tema com pelo menos 3 caracteres.')
  .max(120, 'O tema pode ter no máximo 120 caracteres.');
