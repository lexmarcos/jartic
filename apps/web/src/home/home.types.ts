import type { RoomListItem } from '../services/api/rooms';

export type HomeViewProps = {
  nickname: string;
  nicknameError: string | null;
  rooms: RoomListItem[];
  isLoading: boolean;
  loadError: string | null;
  actionError: string | null;
  joiningRoomId: string | null;
  onNicknameChange: (value: string) => void;
  onCreateRoom: () => void;
  onJoinRoom: (roomId: string) => void;
  onRefresh: () => void;
};
