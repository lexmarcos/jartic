import { useHomeModel } from './home.model';
import { HomeView } from './home.view';

export function HomeViewModel() {
  const model = useHomeModel();

  return (
    <HomeView
      nickname={model.nickname}
      nicknameError={model.nicknameError}
      rooms={model.rooms}
      isLoading={model.isLoading}
      loadError={model.loadError}
      actionError={model.actionError}
      joiningRoomId={model.joiningRoomId}
      onNicknameChange={model.handleNicknameChange}
      onCreateRoom={model.handleCreateRoom}
      onJoinRoom={model.handleJoinRoom}
      onRefresh={model.handleRefresh}
    />
  );
}
