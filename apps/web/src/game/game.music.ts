import { useCallback, useEffect, useState } from 'react';

import { startGameMusic, stopGameMusic } from '../shared/audio/gameSounds';

const MUSIC_MUTED_KEY = 'jartic:music-muted';

function loadMusicMuted(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(MUSIC_MUTED_KEY) === 'true';
  } catch {
    return false;
  }
}

function saveMusicMuted(muted: boolean) {
  try {
    window.localStorage.setItem(MUSIC_MUTED_KEY, String(muted));
  } catch {
    // A preferência continua válida nesta tela quando o storage está bloqueado.
  }
}

/** Mantém a música ativa somente enquanto a tela de partida está montada. */
export function useGameMusic() {
  const [musicMuted, setMusicMuted] = useState(loadMusicMuted);

  useEffect(() => {
    if (musicMuted) return;
    startGameMusic();
    return stopGameMusic;
  }, [musicMuted]);

  const toggleMusic = useCallback(() => {
    setMusicMuted((current) => {
      const next = !current;
      saveMusicMuted(next);
      return next;
    });
  }, []);

  return { musicMuted, toggleMusic };
}
