import { beforeEach, describe, expect, it } from 'vitest';

import { clearSession, loadSession, saveSession } from '../services/session';

const session = {
  roomId: 'ABC123',
  playerId: 'p1',
  sessionToken: 'token-secreto',
  nickname: 'Suel',
};

describe('session', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
  });

  it('guarda a identidade onde ela sobrevive ao fechamento da aba', () => {
    saveSession(session);

    // `sessionStorage` morre junto com a aba: o token não pode estar só lá,
    // senão voltar à sala custaria a pontuação da partida.
    expect(window.sessionStorage.length).toBe(0);
    expect(window.localStorage.getItem('jartic:session:ABC123')).toContain('token-secreto');
  });

  it('recupera a sessão sem depender de maiúsculas no código da sala', () => {
    saveSession(session);
    expect(loadSession('abc123')).toEqual(session);
  });

  it('esquece a sessão ao sair da sala', () => {
    saveSession(session);
    clearSession('ABC123');
    expect(loadSession('ABC123')).toBeNull();
  });
});
