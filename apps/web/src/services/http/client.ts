import { z } from 'zod';

const API_URL = (import.meta.env.VITE_API_URL ?? 'http://localhost:8080').replace(/\/$/, '');

export function apiUrl(path: string): string {
  return `${API_URL}${path}`;
}

/** URL do WebSocket derivada da URL da API. */
export function socketUrl(roomId: string, sessionToken: string): string {
  const base = API_URL.replace(/^http/, 'ws');
  const params = new URLSearchParams({ roomId, sessionToken });
  return `${base}/ws?${params.toString()}`;
}

const errorBodySchema = z.object({
  error: z.object({ code: z.string(), message: z.string() }),
});

export class ApiError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
  }
}

/**
 * Cliente HTTP mínimo com validação de resposta. Erros do servidor viram
 * `ApiError` com mensagem já pronta para exibição.
 */
export async function request<T>(
  path: string,
  schema: z.ZodType<T>,
  init?: RequestInit,
): Promise<T> {
  let response: Response;
  try {
    response = await fetch(apiUrl(path), {
      ...init,
      headers: {
        'content-type': 'application/json',
        ...(init?.headers ?? {}),
      },
    });
  } catch {
    throw new ApiError('network_error', 'Não foi possível falar com o servidor do Jartic.');
  }

  const text = await response.text();
  const payload: unknown = text ? JSON.parse(text) : null;

  if (!response.ok) {
    const parsed = errorBodySchema.safeParse(payload);
    if (parsed.success) {
      throw new ApiError(parsed.data.error.code, parsed.data.error.message);
    }
    throw new ApiError('unknown_error', 'Algo deu errado. Tente novamente.');
  }

  const result = schema.safeParse(payload);
  if (!result.success) {
    throw new ApiError('invalid_response', 'O servidor respondeu em um formato inesperado.');
  }
  return result.data;
}
