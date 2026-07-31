use axum::{
    extract::{Path, State},
    Json,
};
use serde::{Deserialize, Serialize};

use crate::models::room::GameMode;
use crate::{
    error::{ApiError, ApiResult},
    rooms::{
        apply_effects,
        manager::{room_list_item, CreateRoomInput, RoomListItem},
        state_machine,
    },
    state::AppState,
};

fn default_max_players() -> usize {
    8
}
fn default_score_target() -> u32 {
    120
}
fn default_duration() -> u32 {
    90
}
fn default_public() -> bool {
    true
}
fn default_language() -> String {
    "pt-BR".to_string()
}
fn default_max_words_per_player() -> usize {
    3
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateRoomRequest {
    pub nickname: String,
    pub room_name: String,
    #[serde(default)]
    pub theme: String,
    #[serde(default)]
    pub game_mode: GameMode,
    #[serde(default = "default_max_words_per_player")]
    pub max_words_per_player: usize,
    #[serde(default = "default_max_players")]
    pub max_players: usize,
    #[serde(default = "default_score_target")]
    pub score_target: u32,
    #[serde(default = "default_duration")]
    pub round_duration_seconds: u32,
    #[serde(default = "default_public")]
    pub is_public: bool,
    #[serde(default)]
    pub allow_join_in_progress: bool,
    #[serde(default = "default_language")]
    pub language: String,
}

/// Credenciais temporárias do jogador. O `sessionToken` só volta para quem
/// acabou de entrar e nunca é exposto a terceiros.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionResponse {
    pub room_id: String,
    pub player_id: String,
    pub session_token: String,
    pub nickname: String,
}

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct JoinRoomRequest {
    pub nickname: String,
}

pub async fn list_rooms(State(state): State<AppState>) -> Json<Vec<RoomListItem>> {
    Json(state.rooms.list_public())
}

pub async fn create_room(
    State(state): State<AppState>,
    Json(payload): Json<CreateRoomRequest>,
) -> ApiResult<Json<SessionResponse>> {
    let (room_id, outcome) = state.rooms.create_room(CreateRoomInput {
        nickname: payload.nickname,
        room_name: payload.room_name,
        theme: payload.theme,
        game_mode: payload.game_mode,
        max_words_per_player: payload.max_words_per_player,
        max_players: payload.max_players,
        score_target: payload.score_target,
        round_duration_seconds: payload.round_duration_seconds,
        is_public: payload.is_public,
        allow_join_in_progress: payload.allow_join_in_progress,
        language: payload.language,
    })?;

    if payload.game_mode == GameMode::Classic {
        if let Some(shared) = state.rooms.get(&room_id) {
            let effect = {
                let mut room = shared.lock();
                state_machine::prefetch_words(&mut room)
            };
            if let Some(effect) = effect {
                apply_effects(&state, &room_id, vec![effect]);
            }
        }
    }

    Ok(Json(SessionResponse {
        room_id,
        player_id: outcome.player_id,
        session_token: outcome.session_token,
        nickname: outcome.nickname,
    }))
}

pub async fn get_room(
    State(state): State<AppState>,
    Path(room_id): Path<String>,
) -> ApiResult<Json<RoomListItem>> {
    let shared = state.rooms.get(&room_id).ok_or(ApiError::RoomNotFound)?;
    let room = shared.lock();

    if room.status == crate::models::room::RoomStatus::Finished {
        return Err(ApiError::RoomNotFound);
    }

    Ok(Json(room_list_item(&room)))
}

pub async fn join_room(
    State(state): State<AppState>,
    Path(room_id): Path<String>,
    Json(payload): Json<JoinRoomRequest>,
) -> ApiResult<Json<SessionResponse>> {
    let outcome = state.rooms.join_room(&room_id, &payload.nickname)?;

    Ok(Json(SessionResponse {
        room_id: room_id.to_uppercase(),
        player_id: outcome.player_id,
        session_token: outcome.session_token,
        nickname: outcome.nickname,
    }))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{config::Config, game::round::INITIAL_WORD_STOCK};

    #[tokio::test]
    async fn creating_a_room_starts_word_prefetch_immediately() {
        let state = AppState::new(Config::from_env());
        let Json(session) = create_room(
            State(state.clone()),
            Json(CreateRoomRequest {
                nickname: "Líder".into(),
                room_name: "Sala".into(),
                theme: "Bosses de Dark Souls 2".into(),
                game_mode: GameMode::Classic,
                max_words_per_player: 3,
                max_players: 8,
                score_target: 120,
                round_duration_seconds: 90,
                is_public: true,
                allow_join_in_progress: false,
                language: "pt-BR".into(),
            }),
        )
        .await
        .expect("sala criada");

        let shared = state.rooms.get(&session.room_id).expect("sala existe");
        let room = shared.lock();
        assert_eq!(room.status, crate::models::room::RoomStatus::Waiting);
        assert_eq!(room.generation_id, 1);
        assert!(
            room.word_generation_pending || room.word_queue.len() == INITIAL_WORD_STOCK,
            "o prefetch deve estar em andamento ou já concluído"
        );
    }

    #[tokio::test]
    async fn creating_a_custom_room_never_starts_ai_prefetch() {
        let state = AppState::new(Config::from_env());
        let Json(session) = create_room(
            State(state.clone()),
            Json(CreateRoomRequest {
                nickname: "Líder".into(),
                room_name: "Sala Custom".into(),
                theme: "Bosses de Dark Souls 2".into(),
                game_mode: GameMode::Custom,
                max_words_per_player: 4,
                max_players: 8,
                score_target: 120,
                round_duration_seconds: 90,
                is_public: true,
                allow_join_in_progress: false,
                language: "pt-BR".into(),
            }),
        )
        .await
        .expect("sala criada");

        let shared = state.rooms.get(&session.room_id).expect("sala existe");
        let room = shared.lock();
        assert_eq!(room.settings.game_mode, GameMode::Custom);
        assert_eq!(room.generation_id, 0);
        assert!(!room.word_generation_pending);
        assert!(room.word_queue.is_empty());
    }

    #[tokio::test]
    async fn creating_a_colors_room_never_starts_ai_prefetch() {
        let state = AppState::new(Config::from_env());
        let Json(session) = create_room(
            State(state.clone()),
            Json(CreateRoomRequest {
                nickname: "Líder".into(),
                room_name: "Sala Cores".into(),
                theme: String::new(),
                game_mode: GameMode::Colors,
                max_words_per_player: 3,
                max_players: 8,
                score_target: 120,
                round_duration_seconds: 90,
                is_public: true,
                allow_join_in_progress: false,
                language: "pt-BR".into(),
            }),
        )
        .await
        .expect("sala criada");

        let shared = state.rooms.get(&session.room_id).expect("sala existe");
        let room = shared.lock();
        assert_eq!(room.settings.game_mode, GameMode::Colors);
        assert_eq!(room.theme, crate::game::colors::ROOM_THEME);
        assert_eq!(room.generation_id, 0);
        assert!(!room.word_generation_pending);
        assert!(room.word_queue.is_empty());
    }
}
