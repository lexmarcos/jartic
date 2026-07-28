import { createContext, useContext } from 'react';

import type { RoomConnection } from './roomConnection.types';

export const RoomConnectionContext = createContext<RoomConnection | null>(null);

export function useRoomConnection(): RoomConnection {
  const connection = useContext(RoomConnectionContext);
  if (!connection) {
    throw new Error('useRoomConnection precisa estar dentro de RoomConnectionProvider.');
  }
  return connection;
}
