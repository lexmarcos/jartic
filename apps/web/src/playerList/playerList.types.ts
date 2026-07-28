import type { PublicPlayer } from '../services/protocol/events';

export type PlayerListProps = {
  players: PublicPlayer[];
  currentPlayerId: string | null;
  canKick: boolean;
  onKick: (playerId: string) => void;
};

export type PlayerRow = PublicPlayer & {
  isYou: boolean;
  kickable: boolean;
};

export type PlayerListViewProps = {
  rows: PlayerRow[];
  maxPlayers: number | null;
  onKick: (playerId: string) => void;
};
