import { z } from 'zod';

/**
 * Identidade temporária do jogador.
 *
 * Fica em `localStorage` para sobreviver a um F5, ao fechamento da aba e até a
 * um reinício do navegador: enquanto a sala existir, o token é o que devolve o
 * jogador ao seu assento com a pontuação intacta. A palavra secreta nunca é
 * guardada.
 *
 * O preço é o token passar a ser compartilhado entre abas do mesmo navegador —
 * duas abas na mesma sala conectam como o mesmo jogador. O servidor trata isso
 * numerando as conexões e obedecendo apenas à mais recente.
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
    window.localStorage.setItem(sessionKey(session.roomId), JSON.stringify(session));
    window.localStorage.setItem(NICKNAME_KEY, session.nickname);
  } catch {
    // Armazenamento indisponível (modo privado, por exemplo): seguimos sem ele.
  }
}

export function loadSession(roomId: string): StoredSession | null {
  try {
    const raw = window.localStorage.getItem(sessionKey(roomId));
    if (!raw) return null;
    const parsed = storedSessionSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function clearSession(roomId: string): void {
  try {
    window.localStorage.removeItem(sessionKey(roomId));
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
