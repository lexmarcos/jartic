use axum::{
    extract::{Query, State, WebSocketUpgrade},
    http::StatusCode,
    response::{IntoResponse, Response},
};
use serde::Deserialize;

use crate::{
    models::room::RoomStatus, rooms::state_machine, state::AppState, websocket::connection,
};

#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WsQuery {
    pub room_id: String,
    pub session_token: String,
}

/// Autentica a conexão pelo token temporário antes do upgrade.
/// Tokens de salas já encerradas não valem mais nada.
pub async fn ws_handler(
    upgrade: WebSocketUpgrade,
    Query(query): Query<WsQuery>,
    State(state): State<AppState>,
) -> Response {
    let Some(shared) = state.rooms.get(&query.room_id) else {
        return (StatusCode::NOT_FOUND, "sala inexistente").into_response();
    };

    let player_id = {
        let mut room = shared.lock();
        if room.status == RoomStatus::Finished {
            return (StatusCode::GONE, "sala encerrada").into_response();
        }
        match room.player_by_token(&query.session_token) {
            Some(player) => player.id.clone(),
            // Quem passou da tolerância deixou o assento guardado. Reivindicar
            // devolve o jogador à sala com o placar intacto.
            None => match state_machine::reclaim_seat(&mut room, &query.session_token) {
                Some(player_id) => player_id,
                None => return (StatusCode::UNAUTHORIZED, "sessão inválida").into_response(),
            },
        }
    };

    let room_id = query.room_id.to_uppercase();

    upgrade.on_upgrade(move |socket| connection::run(state, room_id, player_id, socket))
}
