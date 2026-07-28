import { Navigate, Route, Routes } from 'react-router-dom';

import { CreateRoomPage } from '../createRoom';
import { HomePage } from '../home';
import { RoomPage } from '../room';

export function AppView() {
  return (
    <Routes>
      <Route path="/" element={<HomePage />} />
      <Route path="/create" element={<CreateRoomPage />} />
      <Route path="/room/:roomId" element={<RoomPage />} />
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
