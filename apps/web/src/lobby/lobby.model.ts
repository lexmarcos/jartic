import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { useRoomConnection } from '../services/roomConnection/roomConnection.context';
import { clearSession } from '../services/session';
import type { RoomSettings } from '../services/protocol/events';
import { trackEvent } from '../shared/analytics/track';

const MIN_PLAYERS = 2;

/** Ajustes numéricos da sala, todos controlados por sliders no lobby. */
type NumericSetting =
  'scoreTarget' | 'roundDurationSeconds' | 'maxPlayers' | 'maxWordsPerPlayer';

type SettingsDraft = Partial<Record<NumericSetting, number>>;

/** Ação de saída aguardando a segunda confirmação. */
type PendingExit = 'leave' | 'finish' | null;

/* Arrastar um slider dispara dezenas de eventos: só o valor final vai ao ar. */
const SETTINGS_DEBOUNCE_MS = 180;

function readSetting(settings: RoomSettings, field: NumericSetting): number {
  return field === 'maxWordsPerPlayer' ? settings.custom.maxWordsPerPlayer : settings[field];
}

function applyDraft(settings: RoomSettings, draft: SettingsDraft): RoomSettings {
  const next: RoomSettings = { ...settings, custom: { ...settings.custom } };

  if (draft.scoreTarget !== undefined) next.scoreTarget = draft.scoreTarget;
  if (draft.roundDurationSeconds !== undefined) {
    next.roundDurationSeconds = draft.roundDurationSeconds;
  }
  if (draft.maxPlayers !== undefined) next.maxPlayers = draft.maxPlayers;
  if (draft.maxWordsPerPlayer !== undefined) {
    next.custom.maxWordsPerPlayer = draft.maxWordsPerPlayer;
  }

  return next;
}

/** Regras do lobby: configurações, convite, início e saída da sala. */
export function useLobbyModel() {
  const connection = useRoomConnection();
  const navigate = useNavigate();
  const [linkCopied, setLinkCopied] = useState(false);
  const [pendingExit, setPendingExit] = useState<PendingExit>(null);
  /*
   * O slider precisa responder na hora, mas o valor de verdade mora no
   * servidor. Enquanto o eco do `update_settings` não volta, o rascunho local
   * cobre o valor recebido.
   */
  const [draft, setDraft] = useState<SettingsDraft>({});
  const timers = useRef<Partial<Record<NumericSetting, number>>>({});

  const snapshot = connection.snapshot;
  const serverSettings = snapshot?.room.settings;

  useEffect(() => {
    const pending = timers.current;
    return () => {
      for (const timer of Object.values(pending)) window.clearTimeout(timer);
    };
  }, []);

  // Servidor confirmou o valor: o rascunho já cumpriu o papel dele.
  useEffect(() => {
    if (!serverSettings) return;

    setDraft((current) => {
      let changed = false;
      const next = { ...current };

      for (const field of Object.keys(current) as NumericSetting[]) {
        if (readSetting(serverSettings, field) === current[field]) {
          delete next[field];
          changed = true;
        }
      }

      return changed ? next : current;
    });
  }, [serverSettings]);

  const settings = useMemo(
    () => (serverSettings ? applyDraft(serverSettings, draft) : null),
    [serverSettings, draft],
  );

  const handleCopyLink = useCallback(() => {
    const link = `${window.location.origin}/room/${connection.roomId}`;
    const done = () => {
      setLinkCopied(true);
      trackEvent('lobby_copy_link', {
        room_code: snapshot?.room.code ?? connection.roomId,
      });
      window.setTimeout(() => setLinkCopied(false), 2500);
    };

    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(link).then(done).catch(done);
    } else {
      done();
    }
  }, [connection.roomId, snapshot]);

  const handleStart = useCallback(() => {
    if (!snapshot) return;
    const settings = snapshot.room.settings;
    trackEvent('start_game', {
      room_code: snapshot.room.code,
      game_mode: settings.gameMode,
      max_players: settings.maxPlayers,
      score_target: settings.scoreTarget,
      round_duration_seconds: settings.roundDurationSeconds,
      max_words_per_player: settings.custom.maxWordsPerPlayer,
      player_count: snapshot.players.filter((player) => player.connected).length,
    });
    connection.send({ type: 'start_game' });
  }, [connection, snapshot]);

  /* Sair e finalizar são irreversíveis: passam por uma segunda confirmação. */
  const handleAskLeave = useCallback(() => setPendingExit('leave'), []);
  const handleAskFinishRoom = useCallback(() => setPendingExit('finish'), []);
  const handleCancelExit = useCallback(() => setPendingExit(null), []);

  const handleConfirmExit = useCallback(() => {
    const roomCode = snapshot?.room.code ?? connection.roomId;
    if (pendingExit === 'leave') {
      trackEvent('leave_room', { room_code: roomCode, screen: 'lobby' });
      connection.send({ type: 'leave_room' });
      clearSession(connection.roomId);
      navigate('/', { replace: true });
    } else if (pendingExit === 'finish') {
      trackEvent('finish_room', { room_code: roomCode, screen: 'lobby' });
      connection.send({ type: 'finish_room' });
    }

    setPendingExit(null);
  }, [connection, navigate, pendingExit, snapshot]);

  const handleKick = useCallback(
    (playerId: string) => {
      connection.send({ type: 'kick_player', playerId });
    },
    [connection],
  );

  const handleChangeSetting = useCallback(
    (field: NumericSetting, value: number) => {
      if (!Number.isFinite(value)) return;

      setDraft((current) => ({ ...current, [field]: value }));

      window.clearTimeout(timers.current[field]);
      timers.current[field] = window.setTimeout(() => {
        connection.send({ type: 'update_settings', settings: { [field]: value } });
      }, SETTINGS_DEBOUNCE_MS);
    },
    [connection],
  );

  const handleToggleSetting = useCallback(
    (field: 'isPublic' | 'allowJoinInProgress', value: boolean) => {
      connection.send({ type: 'update_settings', settings: { [field]: value } });
    },
    [connection],
  );

  const connectedCount = snapshot?.players.filter((player) => player.connected).length ?? 0;
  const isPreparing = snapshot?.room.status === 'generatingWords';
  const canStart =
    Boolean(snapshot?.you.isLeader) && connectedCount >= MIN_PLAYERS && !isPreparing;

  const startHint = !snapshot?.you.isLeader
    ? 'Só o líder pode começar a partida.'
    : connectedCount < MIN_PLAYERS
      ? 'É preciso ter pelo menos 2 jogadores conectados.'
      : null;

  return {
    snapshot,
    settings,
    isPreparing,
    canStart,
    startHint,
    linkCopied,
    pendingExit,
    handleCopyLink,
    handleStart,
    handleAskLeave,
    handleAskFinishRoom,
    handleCancelExit,
    handleConfirmExit,
    handleKick,
    handleChangeSetting,
    handleToggleSetting,
  };
}
