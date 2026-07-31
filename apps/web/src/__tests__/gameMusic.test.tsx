import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useGameMusic } from '../game/game.music';
import { startGameMusic, stopGameMusic } from '../shared/audio/gameSounds';

vi.mock('../shared/audio/gameSounds', () => ({
  startGameMusic: vi.fn(),
  stopGameMusic: vi.fn(),
}));

describe('useGameMusic', () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.clearAllMocks();
  });

  it('toca durante a partida e para ao silenciar ou desmontar', () => {
    const { result, unmount } = renderHook(() => useGameMusic());

    expect(result.current.musicMuted).toBe(false);
    expect(startGameMusic).toHaveBeenCalledOnce();

    act(() => result.current.toggleMusic());

    expect(result.current.musicMuted).toBe(true);
    expect(stopGameMusic).toHaveBeenCalledOnce();
    expect(window.localStorage.getItem('jartic:music-muted')).toBe('true');

    act(() => result.current.toggleMusic());

    expect(result.current.musicMuted).toBe(false);
    expect(startGameMusic).toHaveBeenCalledTimes(2);
    expect(window.localStorage.getItem('jartic:music-muted')).toBe('false');

    unmount();
    expect(stopGameMusic).toHaveBeenCalledTimes(2);
  });

  it('respeita a preferência silenciada ao voltar para uma partida', () => {
    window.localStorage.setItem('jartic:music-muted', 'true');

    const { result } = renderHook(() => useGameMusic());

    expect(result.current.musicMuted).toBe(true);
    expect(startGameMusic).not.toHaveBeenCalled();
  });
});
