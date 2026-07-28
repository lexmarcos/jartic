import { z } from 'zod';

/**
 * Identidade temporária do jogador.
 *
 * Fica em `sessionStorage` para sobreviver a um F5 sem vazar entre abas nem
 * persistir depois que o navegador fecha. A palavra secreta nunca é guardada.
 */
const storedSessionSchema = z.object({
  roomId: z.string(),
  playerId: z.string(),
  sessionToken: z.string(),
  nickname: z.string(),
});

export type StoredSession = z.infer<typeof storedSessionSchema>;

const NICKNAME_KEY = 'jartic:nickname';

function sessionKey(roomId: string): string {
  return `jartic:session:${roomId.toUpperCase()}`;
}

export function saveSession(session: StoredSession): void {
  try {
    window.sessionStorage.setItem(sessionKey(session.roomId), JSON.stringify(session));
    window.localStorage.setItem(NICKNAME_KEY, session.nickname);
  } catch {
    // Armazenamento indisponível (modo privado, por exemplo): seguimos sem ele.
  }
}

export function loadSession(roomId: string): StoredSession | null {
  try {
    const raw = window.sessionStorage.getItem(sessionKey(roomId));
    if (!raw) return null;
    const parsed = storedSessionSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function clearSession(roomId: string): void {
  try {
    window.sessionStorage.removeItem(sessionKey(roomId));
  } catch {
    // Nada a fazer.
  }
}

export function loadNickname(): string {
  try {
    return window.localStorage.getItem(NICKNAME_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveNickname(nickname: string): void {
  try {
    window.localStorage.setItem(NICKNAME_KEY, nickname);
  } catch {
    // Nada a fazer.
  }
}
