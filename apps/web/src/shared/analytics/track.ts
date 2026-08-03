import type { ServerEvent } from '../../services/protocol/events';

/**
 * Catálogo tipado dos eventos do Google Analytics.
 *
 * O nome do evento é a chave e o tipo do valor é o payload permitido — errar
 * um nome (ou um parâmetro) vira erro de compilação. Nomes seguem o padrão
 * snake_case do GA4; parâmetros são escalares e nunca carregam PII: o texto
 * de um palpite ou a palavra secreta não saem do navegador.
 */
export type AnalyticsEvents = {
  create_flow_started: Record<string, never>;
  create_room: {
    theme: string;
    game_mode: string;
    max_players: number;
    score_target: number;
    max_words_per_player: number;
    round_duration_seconds: number;
    is_public: boolean;
    allow_join_in_progress: boolean;
    language: string;
  };
  join_room: {
    room_id: string;
    room_code?: string;
    theme?: string | null;
    player_count?: number;
    max_players?: number;
    game_mode?: string;
    allow_join_in_progress?: boolean;
  };
  lobby_copy_link: { room_code: string };
  start_game: {
    room_code: string;
    game_mode: string;
    max_players: number;
    score_target: number;
    round_duration_seconds: number;
    max_words_per_player: number;
    player_count: number;
  };
  leave_room: { room_code: string; screen: 'lobby' | 'game' };
  finish_room: { room_code: string; screen: 'lobby' | 'podium' };
  word_submission_ready: { game_mode: string; word_count: number };
  choose_word: { room_code: string; round_number: number; choice_index: number };
  choose_target_color: { room_code: string; round_number: number; choice_index: number };
  request_hint: {
    room_code: string;
    round_number: number;
    hints_used: number;
    max_hints: number;
  };
  submit_guess: { room_code: string; round_number: number; text_length: number };
  continue_game: { mode: 'same_theme' | 'new_theme'; theme?: string };
  consent_accepted: Record<string, never>;
  game_started: { score_target: number };
  word_submission_started: { max_words_per_player: number; player_count: number };
  round_started: { round_number: number; duration_seconds: number; player_count: number };
  round_ended: {
    reason: string;
    hits_count: number;
    drawer_points: number;
    word_length: number;
  };
  guess_result: { outcome: string; points: number };
  game_ended: { winner_count: number; player_count: number };
  room_closed: { reason: string };
};

/** Um evento pronto para disparar — nome e payload casados pelo tipo. */
export type AnalyticsEvent = {
  [K in keyof AnalyticsEvents]: { name: K; params: AnalyticsEvents[K] };
}[keyof AnalyticsEvents];

/**
 * Dispara um evento no GA4.
 *
 * Degrada em silêncio: sem `gtag` (testes, bloqueador, ambiente sem script)
 * ou com consentimento negado — o próprio gtag descarta o envio — o jogo
 * segue intocado.
 */
export function trackEvent<K extends keyof AnalyticsEvents>(
  name: K,
  params: AnalyticsEvents[K],
): void {
  try {
    window.gtag?.('event', name, params);
  } catch {
    // Telemetria nunca pode derrubar o jogo.
  }
}

/**
 * Converte eventos discretos do protocolo em eventos de analytics.
 *
 * Eventos de estado (`room.snapshot`, `draw.*`, `chat.message`, ...) não são
 * eventos de interesse e devolvem `null`. Função pura: o mapeamento é testável
 * sem socket.
 */
export function toAnalyticsEvents(event: ServerEvent): AnalyticsEvent[] | null {
  switch (event.type) {
    case 'game.started':
      return [{ name: 'game_started', params: { score_target: event.scoreTarget } }];
    case 'word_submission.started':
      return [
        {
          name: 'word_submission_started',
          params: {
            max_words_per_player: event.submission.maxWordsPerPlayer,
            player_count: event.submission.players.length,
          },
        },
      ];
    case 'round.started':
      return [
        {
          name: 'round_started',
          params: {
            round_number: event.round.number,
            duration_seconds: event.round.durationSeconds,
            player_count: event.players.length,
          },
        },
      ];
    case 'round.ended':
      return [
        {
          name: 'round_ended',
          params: {
            reason: event.reason,
            hits_count: event.hits.length,
            drawer_points: event.drawerPoints,
            word_length: event.word.length,
          },
        },
      ];
    case 'guess.result':
      return [
        { name: 'guess_result', params: { outcome: event.outcome, points: event.points } },
      ];
    case 'game.ended':
      return [
        {
          name: 'game_ended',
          params: {
            winner_count: event.winnerIds.length,
            player_count: event.podium.length,
          },
        },
      ];
    case 'room.closed':
      return [{ name: 'room_closed', params: { reason: event.reason } }];
    default:
      return null;
  }
}

/**
 * O servidor reenvia eventos depois de uma reconexão (o reducer descarta os
 * duplicados pelo `eventId`, mas este hook fica fora dele). Sem o dedup aqui,
 * uma queda de rede contaria uma rodada duas vezes.
 */
const MAX_SEEN_EVENT_IDS = 300;

const seenEventIds = new Set<string>();

/** Dispara os eventos mapeados de uma mensagem do servidor, uma vez cada. */
export function trackServerEvent(event: ServerEvent): void {
  if (seenEventIds.has(event.eventId)) return;
  seenEventIds.add(event.eventId);
  if (seenEventIds.size > MAX_SEEN_EVENT_IDS) {
    const oldest = seenEventIds.values().next().value;
    if (oldest) seenEventIds.delete(oldest);
  }

  const mapped = toAnalyticsEvents(event);
  if (!mapped) return;
  for (const { name, params } of mapped) trackEvent(name, params);
}

/** Esvazia o histórico de eventos vistos — usado pelos testes. */
export function clearSeenEventIds(): void {
  seenEventIds.clear();
}
