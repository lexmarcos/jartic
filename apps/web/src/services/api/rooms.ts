import { z } from 'zod';

import { request } from '../http/client';
import {
  customGameSettingsSchema,
  gameModeSchema,
  roomStatusSchema,
  type GameMode,
} from '../protocol/events';

export const roomListItemSchema = z.object({
  id: z.string(),
  code: z.string(),
  name: z.string(),
  theme: z.string().nullable(),
  status: roomStatusSchema,
  statusLabel: z.string(),
  playerCount: z.number(),
  maxPlayers: z.number(),
  joinable: z.boolean(),
  gameMode: gameModeSchema,
  custom: customGameSettingsSchema,
  scoreTarget: z.number(),
  roundDurationSeconds: z.number(),
  allowJoinInProgress: z.boolean(),
});
export type RoomListItem = z.infer<typeof roomListItemSchema>;

export const sessionResponseSchema = z.object({
  roomId: z.string(),
  playerId: z.string(),
  sessionToken: z.string(),
  nickname: z.string(),
});
export type SessionResponse = z.infer<typeof sessionResponseSchema>;

export type CreateRoomPayload = {
  nickname: string;
  roomName: string;
  theme: string;
  gameMode: GameMode;
  maxWordsPerPlayer: number;
  maxPlayers: number;
  scoreTarget: number;
  roundDurationSeconds: number;
  isPublic: boolean;
  allowJoinInProgress: boolean;
  language: string;
};

export function listRooms(): Promise<RoomListItem[]> {
  return request('/api/rooms', z.array(roomListItemSchema));
}

export function getRoom(roomId: string): Promise<RoomListItem> {
  return request(`/api/rooms/${encodeURIComponent(roomId)}`, roomListItemSchema);
}

export function createRoom(payload: CreateRoomPayload): Promise<SessionResponse> {
  return request('/api/rooms', sessionResponseSchema, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function joinRoom(roomId: string, nickname: string): Promise<SessionResponse> {
  return request(`/api/rooms/${encodeURIComponent(roomId)}/join`, sessionResponseSchema, {
    method: 'POST',
    body: JSON.stringify({ nickname }),
  });
}
