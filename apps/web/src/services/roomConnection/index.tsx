import type { ReactNode } from 'react';

import type { StoredSession } from '../session';
import { RoomConnectionContext } from './roomConnection.context';
import { useRoomConnectionModel } from './roomConnection.model';

type ProviderProps = {
  roomId: string;
  session: StoredSession | null;
  children: ReactNode;
};

export function RoomConnectionProvider({ roomId, session, children }: ProviderProps) {
  const connection = useRoomConnectionModel(roomId, session);

  return (
    <RoomConnectionContext.Provider value={connection}>
      {children}
    </RoomConnectionContext.Provider>
  );
}
