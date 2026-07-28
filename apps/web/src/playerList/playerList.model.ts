import { useMemo } from 'react';

import type { PlayerListProps, PlayerRow } from './playerList.types';

/** Cor estável do avatar: nasce do id para não mudar entre renderizações. */
function avatarHueOf(playerId: string) {
  let hash = 0;
  for (const char of playerId) {
    hash = (hash * 31 + char.charCodeAt(0)) % 360;
  }
  return hash;
}

/** Ordena os jogadores por pontuação e marca quem pode ser removido. */
export function usePlayerListModel(props: PlayerListProps) {
  const rows = useMemo<PlayerRow[]>(() => {
    return [...props.players]
      .sort((a, b) => b.score - a.score || a.nickname.localeCompare(b.nickname))
      .map((player) => ({
        ...player,
        isYou: player.id === props.currentPlayerId,
        kickable: props.canKick && player.id !== props.currentPlayerId,
        initial: player.nickname.trim().charAt(0).toUpperCase() || '?',
        avatarHue: avatarHueOf(player.id),
      }));
  }, [props.players, props.currentPlayerId, props.canKick]);

  return { rows };
}
