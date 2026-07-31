import type { GameMode, PublicPlayer, RoomSettings } from '../services/protocol/events';

export type LobbyViewProps = {
  roomName: string;
  theme: string;
  code: string;
  settings: RoomSettings;
  players: PublicPlayer[];
  currentPlayerId: string;
  isLeader: boolean;
  isPreparing: boolean;
  canStart: boolean;
  startHint: string | null;
  generationError: string | null;
  linkCopied: boolean;
  onCopyLink: () => void;
  onStart: () => void;
  onLeave: () => void;
  onFinishRoom: () => void;
  onKick: (playerId: string) => void;
  onChangeSetting: (
    field: 'scoreTarget' | 'roundDurationSeconds' | 'maxPlayers' | 'maxWordsPerPlayer',
    value: number,
  ) => void;
  onChangeMode: (gameMode: GameMode) => void;
  onToggleSetting: (field: 'isPublic' | 'allowJoinInProgress', value: boolean) => void;
};
