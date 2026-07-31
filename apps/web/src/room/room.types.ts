import type { RoomListItem } from '../services/api/rooms';
import type { ConnectionStatus } from '../services/roomConnection/roomConnection.types';

export type RoomJoinViewProps = {
  room: RoomListItem | null;
  roomId: string;
  nickname: string;
  error: string | null;
  isLoading: boolean;
  isJoining: boolean;
  loadError: string | null;
  onNicknameChange: (value: string) => void;
  onJoin: () => void;
  onGoHome: () => void;
};

export type RoomStage =
  | 'loading'
  | 'lobby'
  | 'wordSubmission'
  | 'game'
  | 'podium'
  | 'closed';

export type RoomStageViewProps = {
  stage: RoomStage;
  connectionStatus: ConnectionStatus;
  closedMessage: string;
  closedReason: 'leaderFinished' | 'decisionTimeout' | 'empty' | 'idle' | null;
  lastError: string | null;
  onDismissError: () => void;
};
