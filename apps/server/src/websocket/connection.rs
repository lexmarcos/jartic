use std::time::Duration;

use axum::extract::ws::{Message, WebSocket};
use futures_util::{SinkExt, StreamExt};
use tokio::sync::mpsc;

use crate::{
    models::{
        events::{ClientEvent, ServerEvent},
        room::ChatKind,
    },
    rooms::state_machine,
    state::AppState,
    websocket::events::{build_snapshot, handle_client_event},
};

/// Intervalo entre pings de keep-alive.
const HEARTBEAT: Duration = Duration::from_secs(20);
/// Silêncio máximo tolerado antes de considerar a conexão morta.
const IDLE_TIMEOUT: Duration = Duration::from_secs(60);
/// Limite de payload aceito por mensagem.
const MAX_FRAME_BYTES: usize = 96 * 1024;

pub async fn run(state: AppState, room_id: String, player_id: String, socket: WebSocket) {
    let (tx, mut rx) = mpsc::unbounded_channel::<String>();

    // Anexa a conexão à sala e devolve o estado oficial.
    {
        let Some(shared) = state.rooms.get(&room_id) else {
            return;
        };
        let mut room = shared.lock();

        let first_time = {
            let Some(player) = room.player_mut(&player_id) else {
                return;
            };
            player.sink = Some(tx.clone());
            let first_time = !player.announced;
            player.announced = true;
            first_time
        };

        state_machine::mark_reconnected(&mut room, &player_id);

        let snapshot = build_snapshot(&room, &player_id);
        room.send_to(
            &player_id,
            ServerEvent::RoomSnapshot {
                snapshot: Box::new(snapshot),
            },
        );

        if room.is_drawer(&player_id) {
            if let Some(round) = room.round.as_ref() {
                let event = ServerEvent::SecretWord {
                    round_id: round.id.clone(),
                    word: round.word.clone(),
                };
                room.send_to(&player_id, event);
            }
        }

        let public = room
            .public_players()
            .into_iter()
            .find(|entry| entry.id == player_id);

        if let Some(public) = public {
            let players = room.public_players();
            if first_time {
                room.broadcast_except(
                    &player_id,
                    ServerEvent::PlayerJoined {
                        player: public,
                        players,
                    },
                );
                let nickname = room.nickname_of(&player_id);
                let message = crate::models::room::ChatMessage {
                    id: uuid::Uuid::new_v4().to_string(),
                    kind: ChatKind::Join,
                    author_id: None,
                    author_name: None,
                    text: format!("{nickname} entrou na sala."),
                };
                room.push_chat(message.clone());
                room.broadcast(ServerEvent::Chat { message });
            } else {
                room.broadcast(ServerEvent::PlayerUpdated {
                    player: public,
                    players,
                });
            }
        }
    }

    let (mut sender, mut receiver) = socket.split();

    let mut writer = tokio::spawn(async move {
        let mut ticker = tokio::time::interval(HEARTBEAT);
        loop {
            tokio::select! {
                message = rx.recv() => match message {
                    Some(text) => {
                        if sender.send(Message::Text(text.into())).await.is_err() {
                            break;
                        }
                    }
                    None => break,
                },
                _ = ticker.tick() => {
                    if sender.send(Message::Ping(Vec::new().into())).await.is_err() {
                        break;
                    }
                }
            }
        }
        let _ = sender.close().await;
    });

    let reader_state = state.clone();
    let reader_room = room_id.clone();
    let reader_player = player_id.clone();

    let mut reader = tokio::spawn(async move {
        loop {
            let incoming = match tokio::time::timeout(IDLE_TIMEOUT, receiver.next()).await {
                Err(_) => {
                    tracing::debug!(room_id = %reader_room, "conexão sem tráfego encerrada");
                    break;
                }
                Ok(None) => break,
                Ok(Some(Err(error))) => {
                    tracing::debug!(error = %error, "erro na conexão websocket");
                    break;
                }
                Ok(Some(Ok(message))) => message,
            };

            match incoming {
                Message::Text(text) => {
                    if text.len() > MAX_FRAME_BYTES {
                        tracing::warn!(room_id = %reader_room, "payload excessivo descartado");
                        continue;
                    }
                    match serde_json::from_str::<ClientEvent>(text.as_str()) {
                        Ok(event) => {
                            let is_leave = matches!(event, ClientEvent::LeaveRoom);
                            tracing::trace!(
                                room_id = %reader_room,
                                event = event.kind(),
                                "evento recebido"
                            );
                            handle_client_event(&reader_state, &reader_room, &reader_player, event);
                            if is_leave {
                                break;
                            }
                        }
                        Err(error) => {
                            tracing::debug!(error = %error, "evento inválido recebido");
                        }
                    }
                }
                Message::Close(_) => break,
                _ => {}
            }
        }
    });

    tokio::select! {
        _ = &mut writer => reader.abort(),
        _ = &mut reader => writer.abort(),
    }

    // A saída da conexão inicia o período de tolerância de reconexão.
    if let Some(shared) = state.rooms.get(&room_id) {
        let mut room = shared.lock();
        if room.player(&player_id).is_some() {
            state_machine::mark_disconnected(
                &mut room,
                &player_id,
                state.config.player_reconnect_grace,
            );
        }
    }
}
