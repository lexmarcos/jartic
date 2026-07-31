import type { PublicPlayer, RoomSettings } from '../services/protocol/events';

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
  /** Ação de saída esperando a segunda confirmação — abre o diálogo. */
  pendingExit: 'leave' | 'finish' | null;
  onCopyLink: () => void;
  onStart: () => void;
  onAskLeave: () => void;
  onAskFinishRoom: () => void;
  onCancelExit: () => void;
  onConfirmExit: () => void;
  onKick: (playerId: string) => void;
  onChangeSetting: (
    field: 'scoreTarget' | 'roundDurationSeconds' | 'maxPlayers' | 'maxWordsPerPlayer',
    value: number,
  ) => void;
  onToggleSetting: (field: 'isPublic' | 'allowJoinInProgress', value: boolean) => void;
};
