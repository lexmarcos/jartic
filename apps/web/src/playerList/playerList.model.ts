import { useMemo } from 'react';

import type { PlayerListProps, PlayerRow } from './playerList.types';

/** Ordena os jogadores por pontuação e marca quem pode ser removido. */
export function usePlayerListModel(props: PlayerListProps) {
  const rows = useMemo<PlayerRow[]>(() => {
    return [...props.players]
      .sort((a, b) => b.score - a.score || a.nickname.localeCompare(b.nickname))
      .map((player) => ({
        ...player,
        isYou: player.id === props.currentPlayerId,
        kickable: props.canKick && player.id !== props.currentPlayerId,
      }));
  }, [props.players, props.currentPlayerId, props.canKick]);

  return { rows };
}
