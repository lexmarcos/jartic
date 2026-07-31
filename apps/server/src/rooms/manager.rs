use std::{
    collections::{HashSet, VecDeque},
    sync::Arc,
    time::Instant,
};

use dashmap::DashMap;
use parking_lot::Mutex;
use rand::Rng;
use serde::Serialize;

use crate::{
    config::Config,
    error::{ApiError, ApiResult},
    game::colors,
    models::{
        events::{ServerEnvelope, ServerEvent},
        player::{sanitize_nickname, unique_nickname, Player, PlayerId},
        room::{CustomGameSettings, GameMode, Room, RoomSettings, RoomStatus},
    },
};

/// Alfabeto sem caracteres ambíguos (0/O, 1/I) para o código da sala.
const CODE_ALPHABET: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_LENGTH: usize = 6;

pub type SharedRoom = Arc<Mutex<Room>>;

impl Room {
    /// Envia um evento a um jogador específico. Falhas de envio significam
    /// apenas que a conexão já morreu; o ticker cuida da limpeza.
    pub fn send_to(&self, player_id: &str, event: ServerEvent) {
        if let Some(player) = self.player(player_id) {
            if let Some(sink) = &player.sink {
                let envelope = ServerEnvelope::new(Some(self.id.clone()), event);
                let _ = sink.send(envelope.to_json());
            }
        }
    }

    pub fn broadcast(&self, event: ServerEvent) {
        let payload = ServerEnvelope::new(Some(self.id.clone()), event).to_json();
        for player in &self.players {
            if let Some(sink) = &player.sink {
                let _ = sink.send(payload.clone());
            }
        }
    }

    pub fn broadcast_except(&self, excluded: &str, event: ServerEvent) {
        let payload = ServerEnvelope::new(Some(self.id.clone()), event).to_json();
        for player in &self.players {
            if player.id == excluded {
                continue;
            }
            if let Some(sink) = &player.sink {
                let _ = sink.send(payload.clone());
            }
        }
    }
}

/// Item exposto na listagem pública. Nunca contém palavra secreta nem tokens.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RoomListItem {
    pub id: String,
    pub code: String,
    pub name: String,
    /// Só é revelado quando a sala é pública.
    pub theme: Option<String>,
    pub status: RoomStatus,
    pub status_label: &'static str,
    pub player_count: usize,
    pub max_players: usize,
    pub joinable: bool,
    pub game_mode: GameMode,
    pub custom: CustomGameSettings,
    pub score_target: u32,
    pub round_duration_seconds: u32,
    pub allow_join_in_progress: bool,
}

pub struct CreateRoomInput {
    pub nickname: String,
    pub room_name: String,
    pub theme: String,
    pub game_mode: GameMode,
    pub max_words_per_player: usize,
    pub max_players: usize,
    pub score_target: u32,
    pub round_duration_seconds: u32,
    pub is_public: bool,
    pub allow_join_in_progress: bool,
    pub language: String,
}

pub struct JoinOutcome {
    pub player_id: PlayerId,
    pub session_token: String,
    pub nickname: String,
}

pub struct RoomManager {
    rooms: DashMap<String, SharedRoom>,
    config: Arc<Config>,
}

impl RoomManager {
    pub fn new(config: Arc<Config>) -> Self {
        Self {
            rooms: DashMap::new(),
            config,
        }
    }

    pub fn get(&self, room_id: &str) -> Option<SharedRoom> {
        self.rooms
            .get(&room_id.to_uppercase())
            .map(|entry| entry.clone())
    }

    pub fn all(&self) -> Vec<(String, SharedRoom)> {
        self.rooms
            .iter()
            .map(|entry| (entry.key().clone(), entry.value().clone()))
            .collect()
    }

    pub fn remove(&self, room_id: &str) {
        self.rooms.remove(&room_id.to_uppercase());
    }

    pub fn count(&self) -> usize {
        self.rooms.len()
    }

    fn generate_code(&self) -> String {
        let mut rng = rand::thread_rng();
        loop {
            let code: String = (0..CODE_LENGTH)
                .map(|_| CODE_ALPHABET[rng.gen_range(0..CODE_ALPHABET.len())] as char)
                .collect();
            if !self.rooms.contains_key(&code) {
                return code;
            }
        }
    }

    pub fn create_room(&self, input: CreateRoomInput) -> ApiResult<(String, JoinOutcome)> {
        let nickname = sanitize_nickname(&input.nickname)
            .ok_or_else(|| ApiError::Validation("Informe um apelido válido.".into()))?;

        let room_name = sanitize_text(&input.room_name, 40)
            .ok_or_else(|| ApiError::Validation("Informe o nome da sala.".into()))?;

        let theme = if input.game_mode == GameMode::Colors {
            colors::ROOM_THEME.to_string()
        } else {
            sanitize_text(&input.theme, self.config.max_theme_length)
                .ok_or_else(|| ApiError::Validation("Informe o tema dos desenhos.".into()))?
        };

        if !(1..=10).contains(&input.max_words_per_player) {
            return Err(ApiError::Validation(
                "O máximo de palavras por jogador deve ficar entre 1 e 10.".into(),
            ));
        }
        if !input.game_mode.uses_ai_words() && !(30..=500).contains(&input.score_target) {
            return Err(ApiError::Validation(
                "A pontuação máxima deve ficar entre 30 e 500.".into(),
            ));
        }

        let settings = RoomSettings {
            game_mode: input.game_mode,
            custom: CustomGameSettings {
                max_words_per_player: input.max_words_per_player,
                word_submission_duration_seconds: 60,
            },
            max_players: input.max_players.clamp(2, self.config.max_players_per_room),
            score_target: if !input.game_mode.uses_ai_words() {
                input.score_target
            } else {
                input.score_target.clamp(30, 500)
            },
            round_duration_seconds: input.round_duration_seconds.clamp(30, 180),
            is_public: input.is_public,
            allow_join_in_progress: input.allow_join_in_progress,
            language: if input.language.trim().is_empty() {
                "pt-BR".to_string()
            } else {
                input.language.trim().to_string()
            },
        };

        let code = self.generate_code();
        let mut leader = Player::new(nickname);
        leader.score = 0;

        let outcome = JoinOutcome {
            player_id: leader.id.clone(),
            session_token: leader.session_token.clone(),
            nickname: leader.nickname.clone(),
        };

        let room = Room {
            id: code.clone(),
            code: code.clone(),
            name: room_name,
            theme,
            settings,
            status: RoomStatus::Waiting,
            leader_id: leader.id.clone(),
            players: vec![leader],
            turn_order: Vec::new(),
            turn_cursor: 0,
            used_words: Vec::new(),
            used_words_normalized: HashSet::new(),
            word_queue: VecDeque::new(),
            round: None,
            round_number: 0,
            winner_id: None,
            winner_ids: Vec::new(),
            phase_ends_at: None,
            last_activity: Instant::now(),
            decision_timeout_ms: self.config.game_decision_timeout.as_millis() as u64,
            generation_id: 0,
            word_generation_pending: false,
            generation_retry_at: None,
            generation_error: None,
            custom_game: None,
            colors_game: None,
            chat: VecDeque::new(),
            reserved_seats: Vec::new(),
        };

        self.rooms.insert(code.clone(), Arc::new(Mutex::new(room)));
        tracing::info!(room_id = %code, "sala criada");

        Ok((code, outcome))
    }

    pub fn join_room(&self, room_id: &str, nickname: &str) -> ApiResult<JoinOutcome> {
        let shared = self.get(room_id).ok_or(ApiError::RoomNotFound)?;
        let mut room = shared.lock();

        if room.status == RoomStatus::Finished {
            return Err(ApiError::RoomNotFound);
        }
        if room.players.len() >= room.settings.max_players {
            return Err(ApiError::RoomFull);
        }
        if room.status != RoomStatus::Waiting && !room.settings.allow_join_in_progress {
            return Err(ApiError::RoomClosedForJoin);
        }

        let desired = sanitize_nickname(nickname)
            .ok_or_else(|| ApiError::Validation("Informe um apelido válido.".into()))?;
        let taken: Vec<String> = room
            .players
            .iter()
            .map(|player| player.nickname.clone())
            .collect();

        let mut player = Player::new(unique_nickname(&desired, &taken));
        let outcome = JoinOutcome {
            player_id: player.id.clone(),
            session_token: player.session_token.clone(),
            nickname: player.nickname.clone(),
        };
        player.score = 0;

        let joined_in_progress = room.status != RoomStatus::Waiting;
        let player_id = player.id.clone();
        room.players.push(player);
        if joined_in_progress {
            room.turn_order.push(player_id);
        }
        room.touch();
        tracing::info!(room_id = %room.id, "jogador entrou na sala");

        Ok(outcome)
    }

    pub fn list_public(&self) -> Vec<RoomListItem> {
        let mut items: Vec<RoomListItem> = self
            .rooms
            .iter()
            .filter_map(|entry| {
                let room = entry.value().lock();
                if room.status == RoomStatus::Finished || !room.settings.is_public {
                    return None;
                }
                Some(room_list_item(&room))
            })
            .collect();

        items.sort_by(|a, b| {
            b.joinable
                .cmp(&a.joinable)
                .then_with(|| b.player_count.cmp(&a.player_count))
                .then_with(|| a.name.cmp(&b.name))
        });
        items
    }
}

pub fn room_list_item(room: &Room) -> RoomListItem {
    RoomListItem {
        id: room.id.clone(),
        code: room.code.clone(),
        name: room.name.clone(),
        theme: if room.settings.is_public {
            Some(room.theme.clone())
        } else {
            None
        },
        status: room.status,
        status_label: room.status.label(),
        player_count: room.players.len(),
        max_players: room.settings.max_players,
        joinable: room.joinable(),
        game_mode: room.settings.game_mode,
        custom: room.settings.custom.clone(),
        score_target: room.settings.score_target,
        round_duration_seconds: room.settings.round_duration_seconds,
        allow_join_in_progress: room.settings.allow_join_in_progress,
    }
}

/// Limpa texto livre vindo do usuário (nome da sala, tema, mensagens).
pub fn sanitize_text(raw: &str, max_chars: usize) -> Option<String> {
    let cleaned: String = raw
        .chars()
        .filter(|character| !character.is_control())
        .collect::<String>()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");

    if cleaned.is_empty() {
        return None;
    }
    Some(cleaned.chars().take(max_chars).collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn manager() -> RoomManager {
        RoomManager::new(Arc::new(Config::from_env()))
    }

    fn base_input() -> CreateRoomInput {
        CreateRoomInput {
            nickname: "Marcosuel".into(),
            room_name: "Sala do Suel".into(),
            theme: "Bosses de Dark Souls 2".into(),
            game_mode: GameMode::Classic,
            max_words_per_player: 3,
            max_players: 8,
            score_target: 120,
            round_duration_seconds: 90,
            is_public: true,
            allow_join_in_progress: false,
            language: "pt-BR".into(),
        }
    }

    #[test]
    fn creates_room_with_leader() {
        let manager = manager();
        let (room_id, outcome) = manager.create_room(base_input()).expect("sala criada");

        let shared = manager.get(&room_id).expect("sala existe");
        let room = shared.lock();
        assert_eq!(room.players.len(), 1);
        assert_eq!(room.leader_id, outcome.player_id);
        assert_eq!(room.status, RoomStatus::Waiting);
        assert_eq!(room.settings.game_mode, GameMode::Classic);
    }

    #[test]
    fn creates_custom_room_with_validated_settings() {
        let manager = manager();
        let mut input = base_input();
        input.game_mode = GameMode::Custom;
        input.max_words_per_player = 5;

        let (room_id, _) = manager.create_room(input).expect("sala Custom criada");
        let shared = manager.get(&room_id).expect("sala existe");
        let room = shared.lock();

        assert_eq!(room.settings.game_mode, GameMode::Custom);
        assert_eq!(room.settings.custom.max_words_per_player, 5);
        assert_eq!(room.settings.custom.word_submission_duration_seconds, 60);
    }

    #[test]
    fn creates_colors_room_without_custom_or_ai_state() {
        let manager = manager();
        let mut input = base_input();
        input.game_mode = GameMode::Colors;
        input.theme = "qualquer tema enviado por um cliente modificado".into();

        let (room_id, _) = manager.create_room(input).expect("sala Cores criada");
        let shared = manager.get(&room_id).expect("sala existe");
        let room = shared.lock();

        assert_eq!(room.settings.game_mode, GameMode::Colors);
        assert_eq!(room.theme, colors::ROOM_THEME);
        assert!(room.custom_game.is_none());
        assert!(room.colors_game.is_none());
        assert!(!room.word_generation_pending);
    }

    #[test]
    fn rejects_blank_theme() {
        let manager = manager();
        let mut input = base_input();
        input.theme = "   ".into();
        assert!(manager.create_room(input).is_err());
    }

    #[test]
    fn colors_room_does_not_require_a_theme() {
        let manager = manager();
        let mut input = base_input();
        input.game_mode = GameMode::Colors;
        input.theme = "   ".into();

        let (room_id, _) = manager.create_room(input).expect("sala Cores criada");
        let shared = manager.get(&room_id).expect("sala existe");
        assert_eq!(shared.lock().theme, colors::ROOM_THEME);
    }

    #[test]
    fn clamps_non_scoring_settings_to_safe_ranges() {
        let manager = manager();
        let mut input = base_input();
        input.max_players = 999;
        input.round_duration_seconds = 5;

        let (room_id, _) = manager.create_room(input).expect("sala criada");
        let shared = manager.get(&room_id).expect("sala existe");
        let room = shared.lock();

        assert!(room.settings.max_players <= 12);
        assert_eq!(room.settings.round_duration_seconds, 30);
    }

    #[test]
    fn rejects_custom_settings_outside_the_backend_limits() {
        let manager = manager();
        let mut input = base_input();
        input.game_mode = GameMode::Custom;
        input.score_target = 501;
        assert!(manager.create_room(input).is_err());

        let mut input = base_input();
        input.max_words_per_player = 11;
        assert!(manager.create_room(input).is_err());

        let mut input = base_input();
        input.game_mode = GameMode::Colors;
        input.score_target = 501;
        assert!(manager.create_room(input).is_err());
    }

    #[test]
    fn join_deduplicates_nicknames_and_enforces_capacity() {
        let manager = manager();
        let mut input = base_input();
        input.max_players = 2;
        let (room_id, _) = manager.create_room(input).expect("sala criada");

        let second = manager.join_room(&room_id, "Marcosuel").expect("entrou");
        assert_eq!(second.nickname, "Marcosuel (2)");

        let third = manager.join_room(&room_id, "Outro");
        assert!(matches!(third, Err(ApiError::RoomFull)));
    }

    #[test]
    fn private_rooms_stay_out_of_the_public_list() {
        let manager = manager();
        let mut input = base_input();
        input.is_public = false;
        manager.create_room(input).expect("sala criada");

        assert!(manager.list_public().is_empty());
    }

    #[test]
    fn removed_rooms_disappear_immediately() {
        let manager = manager();
        let (room_id, _) = manager.create_room(base_input()).expect("sala criada");
        manager.remove(&room_id);

        assert!(manager.get(&room_id).is_none());
        assert!(manager.list_public().is_empty());
    }

    #[test]
    fn joining_in_progress_appends_the_player_to_the_turn_order_with_zero_points() {
        let manager = manager();
        let mut input = base_input();
        input.allow_join_in_progress = true;
        let (room_id, leader) = manager.create_room(input).expect("sala criada");
        {
            let shared = manager.get(&room_id).expect("sala existe");
            let mut room = shared.lock();
            room.status = RoomStatus::Playing;
            room.turn_order = vec![leader.player_id];
        }

        let newcomer = manager.join_room(&room_id, "Novo").expect("entrou");
        let shared = manager.get(&room_id).expect("sala existe");
        let room = shared.lock();
        assert_eq!(room.turn_order.last(), Some(&newcomer.player_id));
        assert_eq!(room.player(&newcomer.player_id).expect("jogador").score, 0);
    }
}
