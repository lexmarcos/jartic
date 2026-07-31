use std::time::Duration;

use crate::{
    game::colors,
    game::custom::{self, AfterVote, MAX_CUSTOM_WORDS_PER_PLAYER, MIN_CUSTOM_WORDS_PER_PLAYER},
    game::drawing::{append_chunk, validate_chunk, DRAW_EVENTS_PER_WINDOW, DRAW_WINDOW},
    models::{
        events::{ClientEvent, PublicRoom, RoomClosedReason, RoomSnapshot, SelfView, ServerEvent},
        now_ms,
        room::{Room, RoomStatus, RoundPhase},
    },
    rooms::{apply_effects, manager::sanitize_text, state_machine},
    state::AppState,
};

/// Orçamento de mensagens de chat/palpite por jogador.
const CHAT_LIMIT: u32 = 5;
const CHAT_WINDOW: Duration = Duration::from_secs(3);

pub fn build_snapshot(room: &Room, player_id: &str) -> RoomSnapshot {
    let is_leader = room.leader_id == player_id;
    let is_drawer = room.is_drawer(player_id);
    let nickname = room.nickname_of(player_id);
    let has_guessed = room
        .player(player_id)
        .map(|player| player.has_guessed)
        .unwrap_or(false);

    let round = room.round.as_ref().map(|round| {
        let drawer_name = room.nickname_of(&round.drawer_id);
        round.public_view(drawer_name)
    });

    let strokes = room
        .round
        .as_ref()
        .map(|round| round.strokes.clone())
        .unwrap_or_default();

    RoomSnapshot {
        room: PublicRoom {
            id: room.id.clone(),
            code: room.code.clone(),
            name: room.name.clone(),
            theme: room.theme.clone(),
            status: room.status,
            status_label: room.status.label(),
            leader_id: room.leader_id.clone(),
            settings: room.settings.clone(),
            round_number: room.round_number,
            winner_ids: room.winner_ids.clone(),
        },
        players: room.public_players(),
        you: SelfView {
            id: player_id.to_string(),
            nickname,
            is_leader,
            is_drawer,
            has_guessed,
        },
        round,
        phase_ends_at: room.phase_ends_at,
        server_time: now_ms(),
        scoreboard: room.scoreboard(),
        chat: room.chat.iter().cloned().collect(),
        strokes,
        generation_error: room.generation_error.clone(),
        word_submission: room.word_submission_view(player_id),
        topic_vote: room.topic_vote_view(),
    }
}

pub fn send_private_round_state(room: &Room, player_id: &str) {
    if !room.is_drawer(player_id) {
        return;
    }
    let Some(round) = room.round.as_ref() else {
        return;
    };
    match round.phase {
        RoundPhase::Choosing => {
            if let Some(choice_ends_at) = round.choice_ends_at {
                if let Some(colors_round) = round.colors.as_ref() {
                    room.send_to(
                        player_id,
                        ServerEvent::RoundColorChoices {
                            round_id: round.id.clone(),
                            choices: colors_round.target_options,
                            selection_ends_at: choice_ends_at,
                        },
                    );
                } else {
                    room.send_to(
                        player_id,
                        ServerEvent::RoundWordChoices {
                            round_id: round.id.clone(),
                            choices: round.word_choices.clone(),
                            choice_ends_at,
                        },
                    );
                }
            }
        }
        RoundPhase::Starting | RoundPhase::Drawing => {
            if let Some(colors_round) = round.colors.as_ref() {
                if let Some(target) = colors_round.selected_target {
                    room.send_to(
                        player_id,
                        ServerEvent::RoundColorPalette {
                            round_id: round.id.clone(),
                            selected_target_color: target,
                            allowed_drawing_color: colors_round.allowed_drawing_color,
                            palette: colors::palette(colors_round.allowed_drawing_color)
                                .map(str::to_string),
                            auto_selected: false,
                        },
                    );
                }
            } else if let Some(word) = round.word.clone() {
                room.send_to(
                    player_id,
                    ServerEvent::SecretWord {
                        round_id: round.id.clone(),
                        word,
                        max_hints: round.max_hints,
                    },
                );
            }
        }
    }
}

fn deny(room: &Room, player_id: &str, code: &str, message: &str) {
    room.send_to(player_id, ServerEvent::error(code, message));
}

/// Processa um evento do cliente já autenticado.
pub fn handle_client_event(state: &AppState, room_id: &str, player_id: &str, event: ClientEvent) {
    let Some(shared) = state.rooms.get(room_id) else {
        return;
    };

    let effects = {
        let mut room = shared.lock();
        dispatch(state, &mut room, player_id, event)
    };

    if !effects.is_empty() {
        apply_effects(state, room_id, effects);
    }
}

fn dispatch(
    state: &AppState,
    room: &mut Room,
    player_id: &str,
    event: ClientEvent,
) -> Vec<state_machine::SideEffect> {
    let is_leader = room.leader_id == player_id;

    match event {
        ClientEvent::Ping => {
            room.send_to(
                player_id,
                ServerEvent::Pong {
                    server_time: now_ms(),
                },
            );
        }

        ClientEvent::JoinRoom => {
            let snapshot = build_snapshot(room, player_id);
            room.send_to(
                player_id,
                ServerEvent::RoomSnapshot {
                    snapshot: Box::new(snapshot),
                },
            );

            send_private_round_state(room, player_id);
        }

        ClientEvent::LeaveRoom => {
            state_machine::remove_player(room, player_id, "saiu da sala.");
            if room.players.is_empty() {
                return vec![state_machine::finish_room(
                    room,
                    RoomClosedReason::Empty,
                    "A sala ficou vazia.",
                )];
            }
        }

        ClientEvent::StartGame => {
            if !is_leader {
                deny(room, player_id, "not_leader", "Só o líder pode iniciar.");
                return Vec::new();
            }
            if let Some(effect) = state_machine::start_game(room) {
                return vec![effect];
            }
        }

        ClientEvent::SubmitGuess { text } | ClientEvent::ChatMessage { text } => {
            let allowed = room
                .player_mut(player_id)
                .map(|player| player.chat_window.allow(CHAT_LIMIT, CHAT_WINDOW))
                .unwrap_or(false);

            if !allowed {
                deny(
                    room,
                    player_id,
                    "rate_limited",
                    "Calma aí! Muitas mensagens.",
                );
                return Vec::new();
            }

            let Some(clean) = sanitize_text(&text, state.config.max_chat_message_length) else {
                return Vec::new();
            };
            state_machine::handle_message(room, player_id, &clean);
        }

        ClientEvent::ChooseWord {
            round_id,
            choice_index,
        } => {
            if let Err((code, message)) =
                state_machine::choose_word(room, player_id, &round_id, choice_index)
            {
                deny(room, player_id, code, message);
            }
        }

        ClientEvent::ChooseTargetColor {
            round_id,
            choice_index,
        } => {
            if let Err((code, message)) =
                colors::choose_target_color(room, player_id, &round_id, choice_index)
            {
                deny(room, player_id, code, message);
            }
        }

        ClientEvent::RequestHint { round_id } => {
            if let Err((code, message)) = state_machine::request_hint(room, player_id, &round_id) {
                deny(room, player_id, code, message);
            }
        }

        ClientEvent::SubmitCustomWords { words } => {
            if let Err((code, message)) = custom::submit_words(room, player_id, words) {
                deny(room, player_id, code, &message);
            }
        }

        ClientEvent::SetPreparationReady { words } => {
            if let Err((code, message)) = custom::submit_words(room, player_id, words) {
                deny(room, player_id, code, &message);
            } else {
                match custom::set_ready(room, player_id) {
                    Ok(true) => {
                        if custom::finish_word_submission(room) {
                            state_machine::begin_round(room);
                        }
                    }
                    Ok(false) => {}
                    Err((code, message)) => deny(room, player_id, code, &message),
                }
            }
        }

        ClientEvent::SubmitTopicVote { round_id, report } => {
            match custom::submit_topic_vote(room, player_id, &round_id, report) {
                Ok(true) => match custom::finalize_topic_vote(room) {
                    AfterVote::NextRound => state_machine::begin_round(room),
                    AfterVote::EndGame => state_machine::end_game(room),
                },
                Ok(false) => {}
                Err((code, message)) => deny(room, player_id, code, message),
            }
        }

        ClientEvent::DrawStroke {
            stroke_id,
            color,
            width,
            tool,
            points,
        } => {
            if !room.is_drawer(player_id) {
                deny(room, player_id, "not_drawer", "Você não está desenhando.");
                return Vec::new();
            }
            if room
                .round
                .as_ref()
                .map(|round| round.phase != RoundPhase::Drawing)
                .unwrap_or(true)
            {
                return Vec::new();
            }

            let allowed = room
                .player_mut(player_id)
                .map(|player| {
                    player
                        .draw_window
                        .allow(DRAW_EVENTS_PER_WINDOW, DRAW_WINDOW)
                })
                .unwrap_or(false);
            if !allowed {
                return Vec::new();
            }

            let sanitized = match validate_chunk(&stroke_id, &color, width, &points) {
                Ok(points) => points,
                Err(rejection) => {
                    deny(room, player_id, rejection.code(), rejection.message());
                    return Vec::new();
                }
            };

            let validated_color = if room.is_colors() {
                match room
                    .round
                    .as_ref()
                    .map(|round| colors::validate_drawing_color(round, &color, tool))
                {
                    Some(Ok(color)) => color,
                    Some(Err((code, message))) => {
                        deny(room, player_id, code, message);
                        return Vec::new();
                    }
                    None => return Vec::new(),
                }
            } else {
                color
            };

            let round_id = match room.round.as_mut() {
                Some(round) => {
                    let result = append_chunk(
                        &mut round.strokes,
                        &mut round.total_points,
                        &stroke_id,
                        &validated_color,
                        width,
                        tool,
                        sanitized.clone(),
                    );
                    if let Err(rejection) = result {
                        let (code, message) = (rejection.code(), rejection.message());
                        deny(room, player_id, code, message);
                        return Vec::new();
                    }
                    round.id.clone()
                }
                None => return Vec::new(),
            };

            room.broadcast_except(
                player_id,
                ServerEvent::DrawStrokeBroadcast {
                    round_id,
                    stroke_id,
                    color: validated_color,
                    width,
                    tool,
                    points: sanitized,
                },
            );
            room.touch();
        }

        ClientEvent::ClearCanvas => {
            if !room.is_drawer(player_id)
                || room
                    .round
                    .as_ref()
                    .map(|round| round.phase != RoundPhase::Drawing)
                    .unwrap_or(true)
            {
                return Vec::new();
            }
            let round_id = match room.round.as_mut() {
                Some(round) => {
                    round.strokes.clear();
                    round.total_points = 0;
                    round.id.clone()
                }
                None => return Vec::new(),
            };
            room.broadcast_except(player_id, ServerEvent::DrawClear { round_id });
        }

        ClientEvent::UndoStroke { stroke_id } => {
            if !room.is_drawer(player_id)
                || room
                    .round
                    .as_ref()
                    .map(|round| round.phase != RoundPhase::Drawing)
                    .unwrap_or(true)
            {
                return Vec::new();
            }
            let round_id = match room.round.as_mut() {
                Some(round) => {
                    if let Some(index) = round
                        .strokes
                        .iter()
                        .position(|stroke| stroke.stroke_id == stroke_id)
                    {
                        let removed = round.strokes.remove(index);
                        round.total_points =
                            round.total_points.saturating_sub(removed.points.len());
                    }
                    round.id.clone()
                }
                None => return Vec::new(),
            };
            room.broadcast_except(
                player_id,
                ServerEvent::DrawUndo {
                    round_id,
                    stroke_id,
                },
            );
        }

        ClientEvent::KickPlayer { player_id: target } => {
            if !is_leader {
                deny(room, player_id, "not_leader", "Só o líder pode remover.");
                return Vec::new();
            }
            if target == player_id {
                return Vec::new();
            }
            room.send_to(
                &target,
                ServerEvent::RoomClosed {
                    reason: RoomClosedReason::LeaderFinished,
                    message: "Você foi removido da sala pelo líder.".into(),
                },
            );
            state_machine::remove_player(room, &target, "foi removido pelo líder.");
        }

        ClientEvent::UpdateSettings { settings } => {
            if !is_leader {
                deny(room, player_id, "not_leader", "Só o líder pode configurar.");
                return Vec::new();
            }
            if room.status != RoomStatus::Waiting {
                deny(
                    room,
                    player_id,
                    "game_in_progress",
                    "As configurações só mudam antes da partida.",
                );
                return Vec::new();
            }

            let mut prefetch_after_update = false;
            if let Some(value) = settings.game_mode {
                if value != room.settings.game_mode {
                    room.settings.game_mode = value;
                    room.custom_game = None;
                    room.colors_game = None;
                    room.word_queue.clear();
                    room.used_words.clear();
                    room.used_words_normalized.clear();
                    room.generation_id += 1;
                    room.word_generation_pending = false;
                    room.generation_retry_at = None;
                    room.generation_error = None;
                    prefetch_after_update = room.uses_ai_words();
                }
            }
            if let Some(value) = settings.max_words_per_player {
                if !(MIN_CUSTOM_WORDS_PER_PLAYER..=MAX_CUSTOM_WORDS_PER_PLAYER).contains(&value) {
                    deny(
                        room,
                        player_id,
                        "invalid_max_words",
                        "O máximo de palavras deve ficar entre 1 e 10.",
                    );
                    return Vec::new();
                }
                room.settings.custom.max_words_per_player = value;
            }
            if let Some(value) = settings.max_players {
                room.settings.max_players =
                    value.clamp(room.players.len().max(2), state.config.max_players_per_room);
            }
            if let Some(value) = settings.score_target {
                if !room.uses_ai_words() && !(30..=500).contains(&value) {
                    deny(
                        room,
                        player_id,
                        "invalid_score_target",
                        "A pontuação máxima deve ficar entre 30 e 500.",
                    );
                    return Vec::new();
                }
                room.settings.score_target = value.clamp(30, 500);
            }
            if let Some(value) = settings.round_duration_seconds {
                room.settings.round_duration_seconds = value.clamp(30, 180);
            }
            if let Some(value) = settings.is_public {
                room.settings.is_public = value;
            }
            if let Some(value) = settings.allow_join_in_progress {
                room.settings.allow_join_in_progress = value;
            }

            room.touch();
            let updated = room.settings.clone();
            room.broadcast(ServerEvent::RoomSettingsUpdated { settings: updated });
            if prefetch_after_update {
                if let Some(effect) = state_machine::prefetch_words(room) {
                    return vec![effect];
                }
            }
        }

        ClientEvent::ContinueGame { mode, theme } => {
            if !is_leader {
                deny(room, player_id, "not_leader", "Só o líder pode continuar.");
                return Vec::new();
            }
            match state_machine::continue_game(room, mode, theme) {
                Some(effect) => return vec![effect],
                None => {
                    deny(
                        room,
                        player_id,
                        "invalid_continue",
                        "Não foi possível continuar com esse tema.",
                    );
                }
            }
        }

        ClientEvent::FinishRoom => {
            if !is_leader {
                deny(room, player_id, "not_leader", "Só o líder pode finalizar.");
                return Vec::new();
            }
            return vec![state_machine::finish_room(
                room,
                RoomClosedReason::LeaderFinished,
                "O líder finalizou a sala.",
            )];
        }
    }

    Vec::new()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        config::Config,
        models::room::GameMode,
        models::room::{DrawTool, Point},
        rooms::manager::CreateRoomInput,
    };

    /// Sala pronta com líder e um segundo jogador, ambos "conectados".
    fn setup() -> (AppState, String, String, String) {
        let state = AppState::new(Config::from_env());

        let (room_id, leader) = state
            .rooms
            .create_room(CreateRoomInput {
                nickname: "Lider".into(),
                room_name: "Sala".into(),
                theme: "Animais".into(),
                game_mode: GameMode::Classic,
                max_words_per_player: 3,
                max_players: 8,
                score_target: 120,
                round_duration_seconds: 60,
                is_public: true,
                allow_join_in_progress: false,
                language: "pt-BR".into(),
            })
            .expect("sala criada");

        let guest = state
            .rooms
            .join_room(&room_id, "Convidado")
            .expect("entrou");

        {
            let shared = state.rooms.get(&room_id).expect("sala existe");
            let mut room = shared.lock();
            for player in room.players.iter_mut() {
                player.connected = true;
                player.announced = true;
            }
        }

        (state, room_id, leader.player_id, guest.player_id)
    }

    fn status(state: &AppState, room_id: &str) -> Option<RoomStatus> {
        state.rooms.get(room_id).map(|shared| shared.lock().status)
    }

    #[tokio::test]
    async fn only_the_leader_can_start_the_game() {
        let (state, room_id, _leader, guest) = setup();

        handle_client_event(&state, &room_id, &guest, ClientEvent::StartGame);
        assert_eq!(status(&state, &room_id), Some(RoomStatus::Waiting));
    }

    #[tokio::test]
    async fn the_leader_can_start_the_game() {
        let (state, room_id, leader, _guest) = setup();

        handle_client_event(&state, &room_id, &leader, ClientEvent::StartGame);
        assert_eq!(status(&state, &room_id), Some(RoomStatus::GeneratingWords));
    }

    #[tokio::test]
    async fn only_the_leader_can_finish_the_room() {
        let (state, room_id, leader, guest) = setup();

        handle_client_event(&state, &room_id, &guest, ClientEvent::FinishRoom);
        assert!(state.rooms.get(&room_id).is_some());

        handle_client_event(&state, &room_id, &leader, ClientEvent::FinishRoom);
        assert!(
            state.rooms.get(&room_id).is_none(),
            "a sala deve sumir da memória"
        );
    }

    #[tokio::test]
    async fn only_the_leader_can_change_settings() {
        let (state, room_id, leader, guest) = setup();

        let patch = |value: u32| ClientEvent::UpdateSettings {
            settings: crate::models::events::SettingsPatch {
                round_duration_seconds: Some(value),
                ..Default::default()
            },
        };

        handle_client_event(&state, &room_id, &guest, patch(120));
        let shared = state.rooms.get(&room_id).expect("sala existe");
        assert_eq!(shared.lock().settings.round_duration_seconds, 60);

        handle_client_event(&state, &room_id, &leader, patch(120));
        assert_eq!(shared.lock().settings.round_duration_seconds, 120);
    }

    #[tokio::test]
    async fn the_leader_cannot_kick_themselves() {
        let (state, room_id, leader, _guest) = setup();

        handle_client_event(
            &state,
            &room_id,
            &leader,
            ClientEvent::KickPlayer {
                player_id: leader.clone(),
            },
        );

        let shared = state.rooms.get(&room_id).expect("sala existe");
        assert_eq!(shared.lock().players.len(), 2);
    }

    #[tokio::test]
    async fn the_leader_can_kick_another_player() {
        let (state, room_id, leader, guest) = setup();

        handle_client_event(
            &state,
            &room_id,
            &leader,
            ClientEvent::KickPlayer {
                player_id: guest.clone(),
            },
        );

        let shared = state.rooms.get(&room_id).expect("sala existe");
        assert!(shared.lock().player(&guest).is_none());
    }

    #[tokio::test]
    async fn players_who_are_not_drawing_cannot_send_strokes() {
        let (state, room_id, _leader, guest) = setup();

        handle_client_event(
            &state,
            &room_id,
            &guest,
            ClientEvent::DrawStroke {
                stroke_id: "s1".into(),
                color: "#000000".into(),
                width: 4.0,
                tool: DrawTool::Pen,
                points: vec![Point { x: 0.1, y: 0.1 }],
            },
        );

        let shared = state.rooms.get(&room_id).expect("sala existe");
        assert!(shared.lock().round.is_none());
    }

    #[tokio::test]
    async fn chat_is_rate_limited_per_player() {
        let (state, room_id, _leader, guest) = setup();

        for index in 0..10 {
            handle_client_event(
                &state,
                &room_id,
                &guest,
                ClientEvent::ChatMessage {
                    text: format!("mensagem {index}"),
                },
            );
        }

        let shared = state.rooms.get(&room_id).expect("sala existe");
        let sent = shared
            .lock()
            .chat
            .iter()
            .filter(|message| message.author_id.as_deref() == Some(guest.as_str()))
            .count();

        assert_eq!(sent, CHAT_LIMIT as usize, "o excedente deve ser descartado");
    }

    #[tokio::test]
    async fn custom_words_are_visible_only_in_the_owners_preparation_snapshot() {
        let (state, room_id, leader, guest) = setup();
        let shared = state.rooms.get(&room_id).expect("sala existe");
        let mut room = shared.lock();
        room.settings.game_mode = GameMode::Custom;
        state_machine::start_game(&mut room);
        custom::submit_words(&mut room, &leader, vec!["Aldia".into()]).expect("palavra");

        let owner_json = serde_json::to_string(&build_snapshot(&room, &leader)).expect("snapshot");
        let guest_json = serde_json::to_string(&build_snapshot(&room, &guest)).expect("snapshot");

        assert!(owner_json.contains("Aldia"));
        assert!(!guest_json.contains("Aldia"));
        assert!(!guest_json.contains("shuffledWords"));
    }

    #[tokio::test]
    async fn custom_ready_events_start_the_first_round_authoritatively() {
        let (state, room_id, leader, guest) = setup();
        {
            let shared = state.rooms.get(&room_id).expect("sala existe");
            shared.lock().settings.game_mode = GameMode::Custom;
        }
        handle_client_event(&state, &room_id, &leader, ClientEvent::StartGame);
        handle_client_event(
            &state,
            &room_id,
            &leader,
            ClientEvent::SubmitCustomWords {
                words: vec!["Aldia".into()],
            },
        );
        handle_client_event(
            &state,
            &room_id,
            &guest,
            ClientEvent::SubmitCustomWords { words: vec![] },
        );
        handle_client_event(
            &state,
            &room_id,
            &leader,
            ClientEvent::SetPreparationReady {
                words: vec!["Aldia".into()],
            },
        );
        handle_client_event(
            &state,
            &room_id,
            &guest,
            ClientEvent::SetPreparationReady { words: vec![] },
        );

        let shared = state.rooms.get(&room_id).expect("sala existe");
        let room = shared.lock();
        assert_eq!(room.status, RoomStatus::Playing);
        assert_eq!(room.drawer_id(), Some(&leader));
        assert_eq!(room.round_number, 1);
    }

    #[tokio::test]
    async fn colors_options_and_palette_are_private_to_the_drawer() {
        let (state, room_id, leader, guest) = setup();
        let shared = state.rooms.get(&room_id).expect("sala existe");
        let mut room = shared.lock();
        room.settings.game_mode = GameMode::Colors;
        let (leader_tx, mut leader_rx) = tokio::sync::mpsc::unbounded_channel();
        let (guest_tx, mut guest_rx) = tokio::sync::mpsc::unbounded_channel();
        room.player_mut(&leader).expect("líder").sink = Some(leader_tx);
        room.player_mut(&guest).expect("convidado").sink = Some(guest_tx);

        state_machine::start_game(&mut room);

        let leader_events: Vec<_> = std::iter::from_fn(|| leader_rx.try_recv().ok()).collect();
        let guest_events: Vec<_> = std::iter::from_fn(|| guest_rx.try_recv().ok()).collect();
        assert!(leader_events
            .iter()
            .any(|event: &String| event.contains("\"type\":\"round.color_choices\"")));
        assert!(!guest_events
            .iter()
            .any(|event: &String| event.contains("\"targetColorOptions\"")));

        let guest_snapshot =
            serde_json::to_string(&build_snapshot(&room, &guest)).expect("snapshot");
        assert!(!guest_snapshot.contains("targetOptions"));
        assert!(!guest_snapshot.contains("allowedDrawingColor"));

        let round_id = room.round.as_ref().expect("rodada").id.clone();
        colors::choose_target_color(&mut room, &leader, &round_id, 0).expect("cor");
        let private_palette = std::iter::from_fn(|| leader_rx.try_recv().ok())
            .find(|event| event.contains("\"type\":\"round.color_palette\""))
            .expect("paleta privada");
        assert!(private_palette.contains("\"palette\""));
        assert!(!std::iter::from_fn(|| guest_rx.try_recv().ok())
            .any(|event| event.contains("\"type\":\"round.color_palette\"")));
    }

    #[tokio::test]
    async fn colors_canvas_accepts_only_the_authorized_palette() {
        let (state, room_id, leader, guest) = setup();
        {
            let shared = state.rooms.get(&room_id).expect("sala existe");
            shared.lock().settings.game_mode = GameMode::Colors;
        }
        handle_client_event(&state, &room_id, &leader, ClientEvent::StartGame);
        let (round_id, allowed_color) = {
            let shared = state.rooms.get(&room_id).expect("sala existe");
            let room = shared.lock();
            let round = room.round.as_ref().expect("rodada");
            (
                round.id.clone(),
                colors::palette(
                    round
                        .colors
                        .as_ref()
                        .expect("estado Cores")
                        .allowed_drawing_color,
                )[0]
                .to_string(),
            )
        };
        handle_client_event(
            &state,
            &room_id,
            &leader,
            ClientEvent::ChooseTargetColor {
                round_id,
                choice_index: 0,
            },
        );

        let stroke = |color: &str| ClientEvent::DrawStroke {
            stroke_id: format!("stroke-{color}"),
            color: color.into(),
            width: 4.0,
            tool: DrawTool::Pen,
            points: vec![Point { x: 0.1, y: 0.1 }],
        };
        handle_client_event(&state, &room_id, &leader, stroke(&allowed_color));
        handle_client_event(&state, &room_id, &leader, stroke("#123456"));
        handle_client_event(
            &state,
            &room_id,
            &leader,
            stroke(&format!("{allowed_color}80")),
        );
        handle_client_event(&state, &room_id, &guest, stroke(&allowed_color));

        let shared = state.rooms.get(&room_id).expect("sala existe");
        let room = shared.lock();
        let strokes = &room.round.as_ref().expect("rodada").strokes;
        assert_eq!(strokes.len(), 1);
        assert_eq!(strokes[0].color, allowed_color);
    }
}
