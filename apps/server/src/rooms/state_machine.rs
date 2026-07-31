use std::time::{Duration, Instant};

use crate::{
    config::Config,
    game::{
        colors,
        custom::{self, AfterVote},
        guesses::{dedupe_key, is_close_guess, is_correct_guess, reveals_word},
        round::{
            first_letter_index, max_hints, next_drawer, pick_reveal_index, INITIAL_WORD_STOCK,
            REFILL_WORD_THRESHOLD, ROUND_RESULTS_SECONDS, WORD_CHOICE_SECONDS,
        },
        scoring::{DefaultScoring, DrawerScoreContext, GuesserScoreContext, ScoringStrategy},
    },
    models::{
        events::{ContinueMode, GuessOutcome, RoomClosedReason, RoundEndReason, ServerEvent},
        now_ms,
        player::{Player, PlayerId},
        room::{
            ActiveRound, ChatKind, ChatMessage, ColorsGameState, GameMode, ReservedSeat, Room,
            RoomStatus, RoundHit, RoundPhase,
        },
    },
};

pub const MIN_PLAYERS: usize = 2;

/// Por quanto tempo o placar de quem caiu fica guardado. Cobre folgadamente
/// uma troca de rede ou um celular que dormiu, sem segurar memória para sempre.
pub const RESERVED_SEAT_TTL: Duration = Duration::from_secs(10 * 60);

/// Efeitos que precisam ser executados fora do lock da sala.
#[derive(Debug)]
pub enum SideEffect {
    RemoveRoom,
    GenerateWords {
        generation_id: u64,
        theme: String,
        amount: usize,
        language: String,
        previously_used: Vec<String>,
    },
}

const SCORING: DefaultScoring = DefaultScoring;

// ---------------------------------------------------------------------------
// Utilitários de chat
// ---------------------------------------------------------------------------

fn new_chat(
    kind: ChatKind,
    author_id: Option<PlayerId>,
    author_name: Option<String>,
    text: String,
) -> ChatMessage {
    ChatMessage {
        id: uuid::Uuid::new_v4().to_string(),
        kind,
        author_id,
        author_name,
        text,
    }
}

fn emit_chat(room: &mut Room, message: ChatMessage) {
    room.push_chat(message.clone());
    room.broadcast(ServerEvent::Chat { message });
}

pub fn system_message(room: &mut Room, text: impl Into<String>) {
    emit_chat(room, new_chat(ChatKind::System, None, None, text.into()));
}

fn broadcast_state(room: &Room) {
    room.broadcast(ServerEvent::RoomStateChanged {
        status: room.status,
        status_label: room.status.label(),
        phase_ends_at: room.phase_ends_at,
        server_time: now_ms(),
    });
}

fn broadcast_players(room: &Room) {
    room.broadcast(ServerEvent::ScoreUpdated {
        scoreboard: room.scoreboard(),
        players: room.public_players(),
    });
}

// ---------------------------------------------------------------------------
// Início da partida e geração de palavras
// ---------------------------------------------------------------------------

/// Começa a preparar o estoque enquanto a sala ainda está no lobby. O status
/// continua `Waiting`: só mostramos a tela de preparação se o líder iniciar
/// antes de a resposta chegar.
pub fn prefetch_words(room: &mut Room) -> Option<SideEffect> {
    if !room.uses_ai_words()
        || !matches!(room.status, RoomStatus::Waiting | RoomStatus::GameResults)
        || room.word_generation_pending
        || room.word_queue.len() >= INITIAL_WORD_STOCK
    {
        return None;
    }

    let amount = INITIAL_WORD_STOCK.saturating_sub(room.word_queue.len());
    let mut previously_used = room.used_words.clone();
    previously_used.extend(room.word_queue.iter().cloned());

    room.generation_id += 1;
    room.word_generation_pending = true;
    room.generation_retry_at = None;
    room.generation_error = None;

    Some(SideEffect::GenerateWords {
        generation_id: room.generation_id,
        theme: room.theme.clone(),
        amount,
        language: room.settings.language.clone(),
        previously_used,
    })
}

/// Prepara a partida e pede palavras à IA. Devolve `None` quando a sala não
/// precisa disparar uma nova geração (inclusive quando o prefetch já está em
/// andamento ou o estoque já ficou pronto).
pub fn start_game(room: &mut Room) -> Option<SideEffect> {
    if !matches!(room.status, RoomStatus::Waiting | RoomStatus::GameResults) {
        return None;
    }
    if room.connected_count() < MIN_PLAYERS {
        room.broadcast(ServerEvent::error(
            "not_enough_players",
            "São necessários pelo menos 2 jogadores conectados.",
        ));
        return None;
    }

    // Uma reposição da partida anterior não pode abastecer a próxima,
    // sobretudo quando o líder escolheu um tema novo.
    if room.status == RoomStatus::GameResults {
        room.word_queue.clear();
        if room.word_generation_pending {
            room.generation_id += 1;
            room.word_generation_pending = false;
        }
        room.generation_retry_at = None;
    }

    for player in room.players.iter_mut() {
        player.score = 0;
        player.round_score = 0;
        player.has_guessed = false;
    }

    room.turn_order = room
        .players
        .iter()
        .filter(|player| player.connected)
        .map(|player| player.id.clone())
        .collect();
    room.turn_cursor = 0;
    room.round_number = 0;
    room.winner_id = None;
    room.winner_ids.clear();
    room.generation_error = None;
    room.phase_ends_at = None;
    room.touch();

    tracing::info!(
        room_id = %room.id,
        score_target = room.settings.score_target,
        "partida iniciada"
    );

    match room.settings.game_mode {
        GameMode::Custom => {
            room.word_queue.clear();
            room.word_generation_pending = false;
            room.generation_retry_at = None;
            room.colors_game = None;
            custom::start_word_submission(room);
            return None;
        }
        GameMode::Colors => {
            room.word_queue.clear();
            room.word_generation_pending = false;
            room.generation_retry_at = None;
            room.custom_game = None;
            room.colors_game = Some(ColorsGameState::default());
            room.status = RoomStatus::Playing;
            room.broadcast(ServerEvent::GameStarted {
                score_target: room.settings.score_target,
                server_time: now_ms(),
            });
            begin_round(room);
            return None;
        }
        GameMode::Classic => {
            room.custom_game = None;
            room.colors_game = None;
        }
    }

    if room.word_queue.len() >= 2 {
        room.status = RoomStatus::Playing;
        room.broadcast(ServerEvent::GameStarted {
            score_target: room.settings.score_target,
            server_time: now_ms(),
        });
        begin_round(room);
        return None;
    }

    let effect = if room.word_generation_pending {
        None
    } else {
        prefetch_words(room)
    };

    room.status = RoomStatus::GeneratingWords;
    broadcast_state(room);
    system_message(room, "Preparando os próximos desenhos...");

    // O prefetch iniciado na criação continua valendo. Sua resposta observará
    // `GeneratingWords` e abrirá a primeira rodada automaticamente.
    effect
}

/// Recebe as palavras geradas. Resultados com `generation_id` antigo são
/// descartados (a sala pode ter sido reiniciada ou encerrada nesse meio-tempo).
pub fn apply_generated_words(
    room: &mut Room,
    generation_id: u64,
    words: Vec<String>,
    warning: Option<String>,
) {
    if room.generation_id != generation_id || !room.word_generation_pending {
        tracing::debug!(room_id = %room.id, "resultado de IA obsoleto descartado");
        return;
    }

    room.word_generation_pending = false;
    room.generation_retry_at = None;

    let mut excluded = room.used_words_normalized.clone();
    excluded.extend(room.word_queue.iter().map(|word| dedupe_key(word)));
    for word in words {
        if excluded.insert(dedupe_key(&word)) {
            room.word_queue.push_back(word);
        }
    }
    room.generation_error = warning.clone();
    room.touch();

    if let Some(text) = warning {
        if matches!(
            room.status,
            RoomStatus::Waiting | RoomStatus::GeneratingWords
        ) {
            room.broadcast(ServerEvent::error("word_generation_fallback", &text));
        }
        system_message(room, text);
    }

    if room.status == RoomStatus::GeneratingWords {
        if room.word_queue.len() < 2 {
            let message = "Não foi possível preparar palavras suficientes.".to_string();
            room.generation_error = Some(message.clone());
            room.status = RoomStatus::Waiting;
            room.phase_ends_at = None;
            broadcast_state(room);
            system_message(room, message);
            return;
        }

        room.status = RoomStatus::Playing;
        room.broadcast(ServerEvent::GameStarted {
            score_target: room.settings.score_target,
            server_time: now_ms(),
        });
        begin_round(room);
    }
}

/// A IA falhou definitivamente: a sala volta para um estado em que o líder
/// pode tentar de novo.
pub fn fail_generation(room: &mut Room, generation_id: u64, message: String) {
    if room.generation_id != generation_id || !room.word_generation_pending {
        return;
    }

    room.word_generation_pending = false;
    room.generation_error = Some(message.clone());
    if room.status == RoomStatus::GeneratingWords {
        room.status = RoomStatus::Waiting;
        room.phase_ends_at = None;
        broadcast_state(room);
        system_message(room, message);
    } else {
        room.generation_retry_at = Some(now_ms() + 5_000);
        room.broadcast(ServerEvent::error(
            "word_generation_failed",
            "Não foi possível repor as palavras agora. Vamos tentar novamente.",
        ));
    }
    tracing::warn!(room_id = %room.id, "geração de palavras falhou");
}

// ---------------------------------------------------------------------------
// Rodadas
// ---------------------------------------------------------------------------

pub fn begin_round(room: &mut Room) {
    match room.settings.game_mode {
        GameMode::Custom => {
            if !custom::begin_round(room) {
                system_message(room, "Não existem mais desenhos pendentes.");
                end_game(room);
            }
            return;
        }
        GameMode::Colors => {
            if !colors::begin_round(room) {
                system_message(
                    room,
                    "Ninguém disponível para desenhar. Encerrando a partida.",
                );
                end_game(room);
            }
            return;
        }
        GameMode::Classic => {}
    }

    let turn_order = room.turn_order.clone();
    let mut cursor = room.turn_cursor;
    let drawer = next_drawer(&turn_order, &mut cursor, &room.players);
    room.turn_cursor = cursor;

    let Some(drawer_id) = drawer else {
        system_message(
            room,
            "Ninguém disponível para desenhar. Encerrando a partida.",
        );
        end_game(room);
        return;
    };

    let Some(first_choice) = room.word_queue.pop_front() else {
        system_message(room, "As palavras acabaram. Encerrando a partida.");
        end_game(room);
        return;
    };
    let Some(second_choice) = room.word_queue.pop_front() else {
        room.word_queue.push_front(first_choice);
        system_message(room, "As palavras acabaram. Encerrando a partida.");
        end_game(room);
        return;
    };

    let word_choices = [first_choice, second_choice];
    for choice in &word_choices {
        let key = dedupe_key(choice);
        if room.used_words_normalized.insert(key) {
            room.used_words.push(choice.clone());
        }
    }

    for player in room.players.iter_mut() {
        player.has_guessed = false;
        player.round_score = 0;
    }

    let now = now_ms();
    let choice_ends_at = now + WORD_CHOICE_SECONDS * 1000;

    room.round_number += 1;
    room.status = RoomStatus::Playing;
    room.phase_ends_at = None;
    room.round = Some(ActiveRound {
        id: uuid::Uuid::new_v4().to_string(),
        number: room.round_number,
        drawer_id: drawer_id.clone(),
        word: None,
        word_choices,
        phase: RoundPhase::Choosing,
        choice_ends_at: Some(choice_ends_at),
        ends_at: None,
        duration_seconds: room.settings.round_duration_seconds,
        strokes: Vec::new(),
        total_points: 0,
        correct: Vec::new(),
        revealed_indices: Vec::new(),
        hints_given: 0,
        max_hints: 0,
        drawer_points: 0,
        target_winner_id: None,
        drawer_grace_until: None,
        colors: None,
    });
    room.touch();

    let drawer_name = room.nickname_of(&drawer_id);
    let (public_round, round_id, choices) = {
        let round = room.round.as_ref().expect("rodada recém-criada");
        (
            round.public_view(drawer_name.clone()),
            round.id.clone(),
            round.word_choices.clone(),
        )
    };

    room.broadcast(ServerEvent::RoundStarted {
        round: public_round,
        players: room.public_players(),
        server_time: now_ms(),
    });
    room.send_to(
        &drawer_id,
        ServerEvent::RoundWordChoices {
            round_id,
            choices,
            choice_ends_at,
        },
    );

    // A palavra jamais aparece em log de rodada.
    tracing::info!(
        room_id = %room.id,
        round = room.round_number,
        "escolha de palavra iniciada"
    );
}

pub fn choose_word(
    room: &mut Room,
    player_id: &str,
    round_id: &str,
    choice_index: usize,
) -> Result<(), (&'static str, &'static str)> {
    let now = now_ms();
    let (drawer_id, word) = {
        let Some(round) = room.round.as_mut() else {
            return Err(("invalid_round", "Esta rodada não está mais ativa."));
        };
        if round.id != round_id || round.phase != RoundPhase::Choosing {
            return Err(("invalid_round", "Esta escolha não está mais disponível."));
        }
        if round.drawer_id != player_id {
            return Err(("not_drawer", "Só o desenhista pode escolher a palavra."));
        }
        if round.choice_ends_at.is_some_and(|deadline| now >= deadline) {
            return Err(("choice_expired", "O tempo para escolher terminou."));
        }
        let Some(word) = round.word_choices.get(choice_index).cloned() else {
            return Err(("invalid_choice", "Escolha uma das duas palavras."));
        };

        round.word = Some(word.clone());
        round.phase = RoundPhase::Drawing;
        round.choice_ends_at = None;
        round.ends_at = Some(now + round.duration_seconds as u64 * 1000);
        round.max_hints = max_hints(&word);

        (round.drawer_id.clone(), word)
    };

    room.touch();
    let drawer_name = room.nickname_of(&drawer_id);
    let public_round = room
        .round
        .as_ref()
        .expect("rodada escolhida")
        .public_view(drawer_name);
    room.broadcast(ServerEvent::RoundStarted {
        round: public_round,
        players: room.public_players(),
        server_time: now,
    });
    let round = room.round.as_ref().expect("rodada escolhida");
    room.send_to(
        &drawer_id,
        ServerEvent::SecretWord {
            round_id: round.id.clone(),
            word,
            max_hints: round.max_hints,
        },
    );
    Ok(())
}

pub fn request_hint(
    room: &mut Room,
    player_id: &str,
    round_id: &str,
) -> Result<(), (&'static str, &'static str)> {
    let (event, drawer_id) = {
        let Some(round) = room.round.as_mut() else {
            return Err(("invalid_hint", "Esta rodada não está mais ativa."));
        };
        if round.id != round_id || round.phase != RoundPhase::Drawing {
            return Err(("invalid_hint", "A dica não está disponível agora."));
        }
        if round.colors.is_some() {
            return Err(("hint_unavailable", "O modo Cores não possui dicas."));
        }
        if round.drawer_id != player_id {
            return Err(("not_drawer", "Só o desenhista pode pedir uma dica."));
        }
        if !round.correct.is_empty() {
            return Err((
                "hint_after_hit",
                "Não é possível dar dica depois de um acerto.",
            ));
        }
        if round.hints_given >= round.max_hints {
            return Err(("hint_limit", "Todas as dicas disponíveis já foram usadas."));
        }

        round.hints_given += 1;
        if round.hints_given == 2 {
            if let Some(index) = first_letter_index(round) {
                round.revealed_indices.push(index);
            }
        } else if round.hints_given > 2 {
            if let Some(index) = pick_reveal_index(round) {
                round.revealed_indices.push(index);
            }
        }

        let hint_number = round.hints_given;
        let word_length = (hint_number == 1).then(|| round.word_length());
        let word_pattern = (hint_number >= 2).then(|| round.pattern());
        let revealed = word_pattern
            .clone()
            .unwrap_or_else(|| format!("{} letras", round.word_length()));
        (
            ServerEvent::RoundHint {
                round_id: round.id.clone(),
                hint_number,
                revealed,
                word_length,
                word_pattern,
                round_value: round.round_value(),
            },
            round.drawer_id.clone(),
        )
    };

    room.touch();
    room.broadcast(event);
    tracing::info!(room_id = %room.id, drawer_id = %drawer_id, "dica solicitada");
    Ok(())
}

fn skip_round(room: &mut Room) {
    let Some(round) = room.round.take() else {
        return;
    };
    let drawer_name = room.nickname_of(&round.drawer_id);
    room.broadcast(ServerEvent::RoundSkipped {
        round_id: round.id,
        drawer_id: round.drawer_id,
        drawer_name,
        server_time: now_ms(),
    });
    room.touch();
    begin_round(room);
}

pub fn end_round(room: &mut Room, reason: RoundEndReason) {
    let Some(round) = room.round.take() else {
        return;
    };

    if room.is_custom() {
        custom::open_topic_vote(room, round, reason);
        return;
    }

    let target_color = round
        .colors
        .as_ref()
        .and_then(|colors| colors.selected_target);
    let allowed_drawing_color = round
        .colors
        .as_ref()
        .map(|colors| colors.allowed_drawing_color);

    room.status = RoomStatus::RoundResults;
    room.phase_ends_at = Some(now_ms() + ROUND_RESULTS_SECONDS * 1000);
    room.touch();

    let drawer_name = room.nickname_of(&round.drawer_id);
    room.broadcast(ServerEvent::RoundEnded {
        round_id: round.id.clone(),
        reason,
        word: round.word.clone().unwrap_or_default(),
        drawer_id: round.drawer_id.clone(),
        drawer_name,
        drawer_points: round.drawer_points,
        hits: round.correct.clone(),
        scoreboard: room.scoreboard(),
        next_phase_ends_at: room.phase_ends_at.unwrap_or_else(now_ms),
        server_time: now_ms(),
        target_color,
        allowed_drawing_color,
    });

    tracing::info!(
        room_id = %room.id,
        round = round.number,
        hits = round.correct.len(),
        ?reason,
        "rodada encerrada"
    );
    // `round` sai de escopo aqui: o snapshot de traços é descartado.
}

pub fn end_game(room: &mut Room) {
    room.round = None;
    room.status = RoomStatus::GameResults;
    room.phase_ends_at = Some(now_ms() + decision_window_ms(room));
    room.touch();

    if room.winner_id.is_none() {
        room.winner_id = room
            .scoreboard()
            .first()
            .map(|entry| entry.player_id.clone())
            .or_else(|| room.players.first().map(|player| player.id.clone()));
    }
    if room.winner_ids.is_empty() {
        room.winner_ids = room.winner_id.iter().cloned().collect();
    }
    let scoreboard = room.scoreboard();
    let podium: Vec<_> = scoreboard.iter().take(3).cloned().collect();
    let Some(winner_id) = room.winner_id.clone() else {
        return;
    };

    room.broadcast(ServerEvent::GameEnded {
        winner_id,
        winner_ids: room.winner_ids.clone(),
        podium,
        scoreboard,
        decision_ends_at: room.phase_ends_at.unwrap_or_else(now_ms),
        server_time: now_ms(),
    });

    room.custom_game = None;
    room.colors_game = None;

    tracing::info!(room_id = %room.id, "partida encerrada");
}

/// Janela de decisão do líder ao fim da partida (60 s por padrão).
fn decision_window_ms(room: &Room) -> u64 {
    room.decision_timeout_ms
}

// ---------------------------------------------------------------------------
// Continuar / finalizar
// ---------------------------------------------------------------------------

pub fn continue_game(
    room: &mut Room,
    mode: ContinueMode,
    new_theme: Option<String>,
) -> Option<SideEffect> {
    if room.status != RoomStatus::GameResults && room.status != RoomStatus::Waiting {
        return None;
    }

    if room.settings.game_mode == GameMode::Colors {
        room.theme = colors::ROOM_THEME.to_string();
    } else if mode == ContinueMode::NewTheme {
        let theme = new_theme
            .as_deref()
            .map(str::trim)
            .filter(|value| !value.is_empty())?;
        room.theme = theme.chars().take(120).collect();
        room.used_words.clear();
        room.used_words_normalized.clear();
        system_message(room, format!("Novo tema: {}", room.theme));
    }

    room.word_queue.clear();
    start_game(room)
}

pub fn finish_room(room: &mut Room, reason: RoomClosedReason, message: &str) -> SideEffect {
    room.status = RoomStatus::Finished;
    room.round = None;
    room.phase_ends_at = None;
    room.word_queue.clear();
    room.used_words.clear();
    room.used_words_normalized.clear();
    room.winner_id = None;
    room.winner_ids.clear();
    room.word_generation_pending = false;
    room.generation_retry_at = None;
    room.custom_game = None;
    room.colors_game = None;
    room.chat.clear();

    room.broadcast(ServerEvent::RoomClosed {
        reason,
        message: message.to_string(),
    });

    tracing::info!(room_id = %room.id, ?reason, "sala encerrada");
    SideEffect::RemoveRoom
}

// ---------------------------------------------------------------------------
// Chat e palpites
// ---------------------------------------------------------------------------

/// Processa uma mensagem enviada durante a partida. O servidor decide se ela é
/// palpite, acerto ou conversa comum.
pub fn handle_message(room: &mut Room, player_id: &str, text: &str) {
    let Some(player) = room.player(player_id) else {
        return;
    };
    let author_name = player.nickname.clone();
    let already_guessed = player.has_guessed;
    room.touch();

    let in_guessing_phase = room.status == RoomStatus::Playing
        && room
            .round
            .as_ref()
            .map(|round| round.phase == RoundPhase::Drawing)
            .unwrap_or(false);

    if !in_guessing_phase {
        emit_chat(
            room,
            new_chat(
                ChatKind::Player,
                Some(player_id.to_string()),
                Some(author_name),
                text.to_string(),
            ),
        );
        return;
    }

    let is_drawer = room.is_drawer(player_id);
    let secret = room
        .round
        .as_ref()
        .and_then(|round| round.word.clone())
        .unwrap_or_default();
    let target_color = room.round.as_ref().and_then(colors::selected_target);

    // Desenhista e quem já acertou continuam conversando, mas não podem
    // entregar a resposta.
    if is_drawer || already_guessed {
        let reveals_answer = target_color
            .map(|color| colors::reveals_color(text, color))
            .unwrap_or_else(|| reveals_word(text, &secret));
        if reveals_answer {
            block_message(room, player_id, &author_name, text, GuessOutcome::Blocked);
            return;
        }
        emit_chat(
            room,
            new_chat(
                ChatKind::Player,
                Some(player_id.to_string()),
                Some(author_name),
                text.to_string(),
            ),
        );
        return;
    }

    let correct = target_color
        .map(|color| colors::is_correct_color_guess(text, color))
        .unwrap_or_else(|| is_correct_guess(text, &secret));
    if correct {
        register_correct_guess(room, player_id, &author_name);
        return;
    }

    // Um palpite quase certo entrega a resposta tanto quanto o certo: quem lê
    // "tucan" no chat descobre a palavra. Some do público, volta só ao autor.
    let close = target_color
        .map(|color| colors::is_close_color_guess(text, color))
        .unwrap_or_else(|| is_close_guess(text, &secret));
    if close {
        block_message(room, player_id, &author_name, text, GuessOutcome::Close);
        return;
    }

    // Mesma proteção para a frase que contém a palavra sem ser um palpite
    // exato ("acho que é um tucano").
    let reveals_answer = target_color
        .map(|color| colors::reveals_color(text, color))
        .unwrap_or_else(|| reveals_word(text, &secret));
    if reveals_answer {
        block_message(room, player_id, &author_name, text, GuessOutcome::Blocked);
        return;
    }

    room.send_to(
        player_id,
        ServerEvent::GuessResult {
            outcome: GuessOutcome::Wrong,
            points: 0,
            text: text.to_string(),
        },
    );

    emit_chat(
        room,
        new_chat(
            ChatKind::Player,
            Some(player_id.to_string()),
            Some(author_name),
            text.to_string(),
        ),
    );
}

/// Retém uma mensagem que entregaria a palavra.
///
/// Ela não vai ao chat público nem ao histórico da sala — nem quem reconectar
/// depois consegue vê-la. O autor recebe a própria mensagem de volta para não
/// achar que o envio falhou.
fn block_message(
    room: &Room,
    player_id: &str,
    author_name: &str,
    text: &str,
    outcome: GuessOutcome,
) {
    room.send_to(
        player_id,
        ServerEvent::GuessResult {
            outcome,
            points: 0,
            text: text.to_string(),
        },
    );
    room.send_to(
        player_id,
        ServerEvent::Chat {
            message: new_chat(
                ChatKind::Close,
                Some(player_id.to_string()),
                Some(author_name.to_string()),
                text.to_string(),
            ),
        },
    );
}

fn register_correct_guess(room: &mut Room, player_id: &str, author_name: &str) {
    let (points, drawer_points, position, drawer_id) = {
        let Some(round) = room.round.as_ref() else {
            return;
        };
        let position = round.correct.len() as u32 + 1;
        let points = SCORING.calculate_guesser_score(GuesserScoreContext {
            position,
            round_value: round.round_value(),
        });
        let drawer_points = SCORING.calculate_drawer_score(DrawerScoreContext {
            position,
            round_value: round.round_value(),
        });
        (points, drawer_points, position, round.drawer_id.clone())
    };

    if let Some(player) = room.player_mut(player_id) {
        player.has_guessed = true;
        player.score += points as i32;
        player.round_score += points as i32;
    }
    if let Some(drawer) = room.player_mut(&drawer_id) {
        drawer.score += drawer_points as i32;
        drawer.round_score += drawer_points as i32;
    }

    if let Some(round) = room.round.as_mut() {
        round.drawer_points += drawer_points as i32;
        round.correct.push(RoundHit {
            player_id: player_id.to_string(),
            nickname: author_name.to_string(),
            points,
            position,
        });
    }

    let target = room.settings.score_target as i32;
    let guesser_score = room
        .player(player_id)
        .map(|player| player.score)
        .unwrap_or(0);
    let drawer_score = room
        .player(&drawer_id)
        .map(|player| player.score)
        .unwrap_or(0);
    let guesser_reached = guesser_score >= target;
    let drawer_reached = drawer_score >= target;
    let target_winner_id = match (guesser_reached, drawer_reached) {
        (true, true) if drawer_score > guesser_score => Some(drawer_id.clone()),
        (true, true) => Some(player_id.to_string()),
        (true, false) => Some(player_id.to_string()),
        (false, true) => Some(drawer_id),
        (false, false) => None,
    };
    if room.is_custom() {
        if let Some(round) = room.round.as_mut() {
            round.target_winner_id = target_winner_id.clone();
        }
    } else {
        room.winner_id = target_winner_id.clone();
    }

    room.send_to(
        player_id,
        ServerEvent::GuessResult {
            outcome: GuessOutcome::Correct,
            points,
            text: String::new(),
        },
    );

    emit_chat(
        room,
        new_chat(
            ChatKind::Correct,
            Some(player_id.to_string()),
            Some(author_name.to_string()),
            format!("{author_name} acertou!"),
        ),
    );

    broadcast_players(room);

    if target_winner_id.is_some() {
        end_round(room, RoundEndReason::ScoreTarget);
    } else if room.eligible_guessers() == 0 {
        end_round(room, RoundEndReason::Everyone);
    }
}

// ---------------------------------------------------------------------------
// Conexão dos jogadores
// ---------------------------------------------------------------------------

pub fn mark_disconnected(room: &mut Room, player_id: &str, grace: Duration) {
    let Some(player) = room.player_mut(player_id) else {
        return;
    };
    player.connected = false;
    player.disconnected_at = Some(Instant::now());
    player.sink = None;

    let nickname = room.nickname_of(player_id);
    let public = room
        .public_players()
        .into_iter()
        .find(|entry| entry.id == player_id);

    if let Some(public) = public {
        room.broadcast(ServerEvent::PlayerUpdated {
            player: public,
            players: room.public_players(),
        });
    }
    system_message(room, format!("{nickname} caiu. Aguardando reconexão..."));

    if room.is_drawer(player_id) {
        let deadline = now_ms() + grace.as_millis() as u64;
        if let Some(round) = room.round.as_mut() {
            round.drawer_grace_until = Some(deadline);
        }
    }

    if room.status == RoomStatus::WordSubmission {
        custom::broadcast_submission_update(room);
        if custom::all_connected_ready(room) && custom::finish_word_submission(room) {
            begin_round(room);
        }
    }

    tracing::info!(room_id = %room.id, "jogador desconectado");
}

/// Declara a queda somente se `epoch` ainda for a conexão vigente do jogador.
///
/// Com o token em `localStorage` duas abas compartilham a mesma sessão. Sem
/// essa checagem, fechar a aba antiga marcaria como caído um jogador que segue
/// online pela aba nova — e, passada a tolerância, ele sairia da sala no meio
/// da partida.
pub fn mark_disconnected_if_current(
    room: &mut Room,
    player_id: &str,
    epoch: u64,
    grace: Duration,
) -> bool {
    let is_current = room
        .player(player_id)
        .is_some_and(|player| player.connection_epoch == epoch);

    if is_current {
        mark_disconnected(room, player_id, grace);
    }

    is_current
}

pub fn mark_reconnected(room: &mut Room, player_id: &str) {
    if let Some(player) = room.player_mut(player_id) {
        player.connected = true;
        player.disconnected_at = None;
    }
    if room.is_drawer(player_id) {
        if let Some(round) = room.round.as_mut() {
            round.drawer_grace_until = None;
        }
    }
    room.touch();
    if room.status == RoomStatus::WordSubmission {
        custom::broadcast_submission_update(room);
    }
}

/// Guarda o placar de quem vai sair por ter estourado a tolerância.
///
/// Só faz sentido para queda de conexão: quem sai pelo botão ou é expulso não
/// deixa assento para trás.
fn reserve_seat(room: &mut Room, player_id: &str) {
    let Some(player) = room.player(player_id) else {
        return;
    };

    let seat = ReservedSeat {
        player_id: player.id.clone(),
        session_token: player.session_token.clone(),
        nickname: player.nickname.clone(),
        score: player.score,
        reserved_at: Instant::now(),
    };

    room.reserved_seats
        .retain(|existing| existing.session_token != seat.session_token);
    room.reserved_seats.push(seat);
}

/// Devolve à sala o jogador cujo assento estava guardado, com o placar intacto.
///
/// Devolve `None` quando não há assento para o token, quando ele já expirou ou
/// quando a sala encheu enquanto o jogador estava fora — nesses casos a
/// conexão é recusada e o cliente mostra o motivo.
pub fn reclaim_seat(room: &mut Room, session_token: &str) -> Option<PlayerId> {
    if room.status == RoomStatus::Finished {
        return None;
    }

    let index = room
        .reserved_seats
        .iter()
        .position(|seat| seat.session_token == session_token)?;

    if room.reserved_seats[index].reserved_at.elapsed() > RESERVED_SEAT_TTL {
        room.reserved_seats.remove(index);
        return None;
    }
    if room.players.len() >= room.settings.max_players {
        return None;
    }

    let seat = room.reserved_seats.remove(index);
    let player_id = seat.player_id.clone();

    let mut player = Player::new(seat.nickname.clone());
    player.id = seat.player_id;
    player.session_token = seat.session_token;
    player.score = seat.score;
    // `announced` evita um segundo "entrou na sala": quem volta recebe a
    // mensagem de retorno logo abaixo.
    player.announced = true;

    room.players.push(player);
    if !room.turn_order.contains(&player_id) {
        room.turn_order.push(player_id.clone());
    }

    let nickname = seat.nickname;
    system_message(
        room,
        format!("{nickname} voltou com {} pontos.", seat.score),
    );
    room.touch();
    tracing::info!(room_id = %room.id, "jogador reivindicou o assento guardado");

    Some(player_id)
}

/// Remove definitivamente um jogador (saída voluntária, expulsão ou tempo de
/// reconexão esgotado).
pub fn remove_player(room: &mut Room, player_id: &str, announce: &str) {
    let Some(index) = room.players.iter().position(|p| p.id == player_id) else {
        return;
    };
    let nickname = room.players[index].nickname.clone();
    room.players.remove(index);
    room.turn_order.retain(|id| id != player_id);

    room.broadcast(ServerEvent::PlayerLeft {
        player_id: player_id.to_string(),
        players: room.public_players(),
    });
    emit_chat(
        room,
        new_chat(
            ChatKind::Leave,
            None,
            None,
            format!("{nickname} {announce}"),
        ),
    );

    if room.leader_id == player_id {
        transfer_leadership(room);
    }

    if room.is_drawer(player_id) {
        let round_not_started = room.round.as_ref().is_some_and(|round| {
            matches!(round.phase, RoundPhase::Choosing | RoundPhase::Starting)
        });
        if round_not_started {
            skip_round(room);
        } else {
            end_round(room, RoundEndReason::DrawerLeft);
        }
    }

    if room.status == RoomStatus::WordSubmission
        && custom::all_connected_ready(room)
        && custom::finish_word_submission(room)
    {
        begin_round(room);
    }

    tracing::info!(room_id = %room.id, "jogador removido da sala");
}

pub fn transfer_leadership(room: &mut Room) {
    let candidate = room
        .players
        .iter()
        .filter(|player| player.connected)
        .min_by_key(|player| player.joined_at)
        .map(|player| player.id.clone());

    let Some(new_leader) = candidate else {
        return;
    };

    room.leader_id = new_leader.clone();
    let nickname = room.nickname_of(&new_leader);

    room.broadcast(ServerEvent::LeaderChanged {
        leader_id: new_leader,
        players: room.public_players(),
    });
    system_message(room, format!("{nickname} agora é o líder da sala."));
    tracing::info!(room_id = %room.id, "liderança transferida");
}

// ---------------------------------------------------------------------------
// Relógio oficial
// ---------------------------------------------------------------------------

/// Avança todos os prazos da sala. Chamado por um único ticker global.
pub fn tick(room: &mut Room, config: &Config) -> Vec<SideEffect> {
    let mut effects = Vec::new();
    let now = now_ms();

    if room.status == RoomStatus::Finished {
        return effects;
    }

    // 1. Jogadores fora do tempo de tolerância saem de vez.
    let grace = config.player_reconnect_grace;
    let expired: Vec<PlayerId> = room
        .players
        .iter()
        .filter(|player| {
            !player.connected
                && player
                    .disconnected_at
                    .map(|moment| moment.elapsed() > grace)
                    .unwrap_or(false)
        })
        .map(|player| player.id.clone())
        .collect();

    for player_id in expired {
        // O placar fica guardado: a queda tira o jogador da sala, não a
        // partida dele.
        reserve_seat(room, &player_id);
        remove_player(room, &player_id, "perdeu a conexão.");
    }

    room.reserved_seats
        .retain(|seat| seat.reserved_at.elapsed() <= RESERVED_SEAT_TTL);

    // 2. Sala sem ninguém desaparece na hora.
    if room.players.is_empty() {
        return vec![finish_room(
            room,
            RoomClosedReason::Empty,
            "A sala ficou vazia.",
        )];
    }

    // 3. Sala parada por tempo demais.
    if room.last_activity.elapsed() > config.room_idle_timeout {
        return vec![finish_room(
            room,
            RoomClosedReason::Idle,
            "A sala foi encerrada por inatividade.",
        )];
    }

    // 4. Prazos de fase.
    match room.status {
        RoomStatus::WordSubmission if phase_deadline_passed(room, now) => {
            finish_custom_submission_and_begin(room);
        }
        RoomStatus::Playing => tick_round(room, now),
        RoomStatus::RoundResults if phase_deadline_passed(room, now) => {
            room.phase_ends_at = None;
            if room.winner_id.is_some() {
                end_game(room);
            } else {
                begin_round(room);
            }
        }
        RoomStatus::TopicVote if phase_deadline_passed(room, now) => {
            match custom::finalize_topic_vote(room) {
                AfterVote::NextRound => begin_round(room),
                AfterVote::EndGame => end_game(room),
            }
        }
        RoomStatus::GameResults if phase_deadline_passed(room, now) => {
            effects.push(finish_room(
                room,
                RoomClosedReason::DecisionTimeout,
                "A sala foi finalizada automaticamente.",
            ));
        }
        _ => {}
    }

    if let Some(effect) = maybe_refill_words(room, now) {
        effects.push(effect);
    }

    effects
}

fn finish_custom_submission_and_begin(room: &mut Room) {
    if custom::finish_word_submission(room) {
        begin_round(room);
    }
}

/// A fase atual já passou do prazo enviado ao cliente?
fn phase_deadline_passed(room: &Room, now: u64) -> bool {
    room.phase_ends_at.is_some_and(|deadline| now >= deadline)
}

fn tick_round(room: &mut Room, now: u64) {
    // Copiamos os prazos antes de mutar a sala para não manter empréstimos.
    let Some((phase, choice_ends_at, ends_at, drawer_grace_until)) =
        room.round.as_ref().map(|round| {
            (
                round.phase,
                round.choice_ends_at,
                round.ends_at,
                round.drawer_grace_until,
            )
        })
    else {
        return;
    };

    // Desenhista sumiu e não voltou.
    if let Some(deadline) = drawer_grace_until {
        if now >= deadline {
            system_message(
                room,
                "O desenhista não voltou. Passando para a próxima rodada.",
            );
            if matches!(phase, RoundPhase::Choosing | RoundPhase::Starting) {
                skip_round(room);
            } else {
                end_round(room, RoundEndReason::DrawerLeft);
            }
            return;
        }
    }

    if phase == RoundPhase::Choosing {
        if choice_ends_at.is_some_and(|deadline| now >= deadline) {
            if room.is_colors() {
                colors::auto_select_target(room);
            } else {
                skip_round(room);
            }
        }
        return;
    }

    if phase == RoundPhase::Starting {
        if choice_ends_at.is_some_and(|deadline| now >= deadline) {
            custom::start_drawing(room);
        }
        return;
    }

    if ends_at.is_some_and(|deadline| now >= deadline) {
        end_round(room, RoundEndReason::TimeUp);
    }
}

fn maybe_refill_words(room: &mut Room, now: u64) -> Option<SideEffect> {
    if !room.uses_ai_words()
        || !matches!(room.status, RoomStatus::Playing | RoomStatus::RoundResults)
        || room.word_queue.len() >= REFILL_WORD_THRESHOLD
        || room.word_generation_pending
        || room
            .generation_retry_at
            .is_some_and(|retry_at| now < retry_at)
    {
        return None;
    }

    let amount = INITIAL_WORD_STOCK.saturating_sub(room.word_queue.len());
    if amount == 0 {
        return None;
    }

    let mut previously_used = room.used_words.clone();
    previously_used.extend(room.word_queue.iter().cloned());
    room.generation_id += 1;
    room.word_generation_pending = true;
    room.generation_retry_at = None;

    Some(SideEffect::GenerateWords {
        generation_id: room.generation_id,
        theme: room.theme.clone(),
        amount,
        language: room.settings.language.clone(),
        previously_used,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{
        player::Player,
        room::{CustomGameSettings, GameMode, RoomSettings, RoomStatus},
    };
    use std::collections::{HashSet, VecDeque};

    fn room_with(player_count: usize) -> Room {
        let players: Vec<Player> = (0..player_count)
            .map(|index| {
                let mut player = Player::new(format!("Jogador {index}"));
                player.connected = true;
                player.announced = true;
                player
            })
            .collect();

        Room {
            id: "ABC123".into(),
            code: "ABC123".into(),
            name: "Sala de teste".into(),
            theme: "Animais brasileiros".into(),
            settings: RoomSettings {
                game_mode: GameMode::Classic,
                custom: CustomGameSettings::default(),
                max_players: 8,
                score_target: 120,
                round_duration_seconds: 60,
                is_public: true,
                allow_join_in_progress: false,
                language: "pt-BR".into(),
            },
            status: RoomStatus::Waiting,
            leader_id: players[0].id.clone(),
            players,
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
            decision_timeout_ms: 60_000,
            generation_id: 0,
            word_generation_pending: false,
            generation_retry_at: None,
            generation_error: None,
            custom_game: None,
            colors_game: None,
            chat: VecDeque::new(),
            reserved_seats: Vec::new(),
        }
    }

    fn words(count: usize) -> Vec<String> {
        (0..count).map(|index| format!("Palavra{index}")).collect()
    }

    fn choose_first_word(room: &mut Room) {
        let drawer = room.drawer_id().cloned().expect("desenhista");
        let round_id = room.round.as_ref().expect("rodada").id.clone();
        choose_word(room, &drawer, &round_id, 0).expect("palavra escolhida");
    }

    #[test]
    fn start_game_requires_two_connected_players() {
        let mut room = room_with(1);
        assert!(start_game(&mut room).is_none());
        assert_eq!(room.status, RoomStatus::Waiting);
    }

    #[test]
    fn prefetch_keeps_the_room_waiting_while_words_are_generated() {
        let mut room = room_with(2);

        let effect = prefetch_words(&mut room).expect("prefetch iniciado");
        assert_eq!(room.status, RoomStatus::Waiting);
        assert!(room.word_generation_pending);
        let SideEffect::GenerateWords {
            amount,
            generation_id,
            ..
        } = effect
        else {
            panic!("esperava pedido de palavras");
        };
        assert_eq!(amount, INITIAL_WORD_STOCK);

        apply_generated_words(&mut room, generation_id, words(INITIAL_WORD_STOCK), None);
        assert_eq!(room.status, RoomStatus::Waiting);
        assert_eq!(room.word_queue.len(), INITIAL_WORD_STOCK);
    }

    #[test]
    fn start_waits_for_an_in_flight_prefetch_without_requesting_twice() {
        let mut room = room_with(2);
        let effect = prefetch_words(&mut room).expect("prefetch iniciado");
        let SideEffect::GenerateWords { generation_id, .. } = effect else {
            panic!("esperava pedido de palavras");
        };

        assert!(start_game(&mut room).is_none());
        assert_eq!(room.status, RoomStatus::GeneratingWords);
        assert_eq!(room.generation_id, generation_id);

        apply_generated_words(&mut room, generation_id, words(INITIAL_WORD_STOCK), None);
        assert_eq!(room.status, RoomStatus::Playing);
        assert_eq!(room.round_number, 1);
    }

    #[test]
    fn start_uses_prefetched_words_immediately() {
        let mut room = room_with(2);
        room.word_queue = words(INITIAL_WORD_STOCK).into();

        assert!(start_game(&mut room).is_none());
        assert_eq!(room.status, RoomStatus::Playing);
        assert_eq!(room.round_number, 1);
        assert_eq!(room.word_queue.len(), INITIAL_WORD_STOCK - 2);
        assert!(!room.word_generation_pending);
    }

    #[test]
    fn game_moves_from_waiting_to_playing_through_word_generation() {
        let mut room = room_with(2);

        let effect = start_game(&mut room).expect("partida iniciada");
        assert_eq!(room.status, RoomStatus::GeneratingWords);
        let SideEffect::GenerateWords { generation_id, .. } = effect else {
            panic!("esperava pedido de palavras");
        };

        apply_generated_words(&mut room, generation_id, words(4), None);
        assert_eq!(room.status, RoomStatus::Playing);
        assert_eq!(room.round_number, 1);
        assert!(room.round.is_some());
    }

    #[test]
    fn stale_generation_results_are_discarded() {
        let mut room = room_with(2);
        let effect = start_game(&mut room).expect("partida iniciada");
        let SideEffect::GenerateWords { generation_id, .. } = effect else {
            panic!("esperava pedido de palavras");
        };

        apply_generated_words(&mut room, generation_id - 1, words(2), None);
        assert_eq!(room.status, RoomStatus::GeneratingWords);
        assert!(room.round.is_none());
    }

    #[test]
    fn failed_generation_lets_the_leader_try_again() {
        let mut room = room_with(2);
        let effect = start_game(&mut room).expect("partida iniciada");
        let SideEffect::GenerateWords { generation_id, .. } = effect else {
            panic!("esperava pedido de palavras");
        };

        fail_generation(&mut room, generation_id, "A IA falhou.".into());
        assert_eq!(room.status, RoomStatus::Waiting);
        assert_eq!(room.generation_error.as_deref(), Some("A IA falhou."));
    }

    #[test]
    fn the_drawer_rotates_every_round() {
        let mut room = room_with(2);
        let first = room.players[0].id.clone();
        let second = room.players[1].id.clone();

        let effect = start_game(&mut room).expect("partida iniciada");
        let SideEffect::GenerateWords { generation_id, .. } = effect else {
            panic!("esperava pedido de palavras");
        };
        apply_generated_words(&mut room, generation_id, words(4), None);

        assert_eq!(room.drawer_id(), Some(&first));

        end_round(&mut room, RoundEndReason::TimeUp);
        assert_eq!(room.status, RoomStatus::RoundResults);

        room.phase_ends_at = Some(now_ms().saturating_sub(1));
        tick(&mut room, &Config::from_env());

        assert_eq!(room.status, RoomStatus::Playing);
        assert_eq!(room.round_number, 2);
        assert_eq!(room.drawer_id(), Some(&second));
    }

    #[test]
    fn correct_guess_scores_by_speed_and_ends_the_round() {
        let mut room = room_with(2);
        let guesser = room.players[1].id.clone();

        let effect = start_game(&mut room).expect("partida iniciada");
        let SideEffect::GenerateWords { generation_id, .. } = effect else {
            panic!("esperava pedido de palavras");
        };
        apply_generated_words(
            &mut room,
            generation_id,
            vec!["Tucano".into(), "Arara".into()],
            None,
        );
        choose_first_word(&mut room);

        if let Some(round) = room.round.as_mut() {
            round.ends_at = Some(now_ms() + 60_000);
        }

        handle_message(&mut room, &guesser, "tucano");

        // Único palpiteiro acertou: a rodada fecha na hora.
        assert_eq!(room.status, RoomStatus::RoundResults);
        let score = room.player(&guesser).expect("jogador").score;
        assert_eq!(score, 10);
        assert_eq!(
            room.player(&room.players[0].id).expect("desenhista").score,
            11
        );
    }

    #[test]
    fn wrong_guess_keeps_the_round_running() {
        let mut room = room_with(2);
        let guesser = room.players[1].id.clone();

        let effect = start_game(&mut room).expect("partida iniciada");
        let SideEffect::GenerateWords { generation_id, .. } = effect else {
            panic!("esperava pedido de palavras");
        };
        apply_generated_words(
            &mut room,
            generation_id,
            vec!["Tucano".into(), "Arara".into()],
            None,
        );
        choose_first_word(&mut room);

        handle_message(&mut room, &guesser, "arara");

        assert_eq!(room.status, RoomStatus::Playing);
        assert_eq!(room.player(&guesser).expect("jogador").score, 0);
    }

    #[test]
    fn the_room_closes_by_itself_after_the_decision_window() {
        let mut room = room_with(2);
        end_game(&mut room);
        assert_eq!(room.status, RoomStatus::GameResults);

        // Ainda dentro da janela: nada acontece.
        assert!(tick(&mut room, &Config::from_env()).is_empty());

        room.phase_ends_at = Some(now_ms().saturating_sub(1));
        let effects = tick(&mut room, &Config::from_env());

        assert!(matches!(effects.as_slice(), [SideEffect::RemoveRoom]));
        assert_eq!(room.status, RoomStatus::Finished);
    }

    #[test]
    fn finishing_the_room_wipes_every_trace_of_the_match() {
        let mut room = room_with(2);
        let effect = start_game(&mut room).expect("partida iniciada");
        let SideEffect::GenerateWords { generation_id, .. } = effect else {
            panic!("esperava pedido de palavras");
        };
        apply_generated_words(&mut room, generation_id, words(2), None);

        let effect = finish_room(&mut room, RoomClosedReason::LeaderFinished, "fim");

        assert!(matches!(effect, SideEffect::RemoveRoom));
        assert_eq!(room.status, RoomStatus::Finished);
        assert!(room.round.is_none());
        assert!(room.word_queue.is_empty());
        assert!(room.used_words.is_empty());
        assert!(room.chat.is_empty());
    }

    #[test]
    fn continuing_with_the_same_theme_keeps_the_used_words() {
        let mut room = room_with(2);
        let effect = start_game(&mut room).expect("partida iniciada");
        let SideEffect::GenerateWords { generation_id, .. } = effect else {
            panic!("esperava pedido de palavras");
        };
        apply_generated_words(&mut room, generation_id, words(2), None);
        end_game(&mut room);

        let effect =
            continue_game(&mut room, ContinueMode::SameTheme, None).expect("continuação aceita");

        let SideEffect::GenerateWords {
            previously_used,
            theme,
            ..
        } = effect
        else {
            panic!("esperava pedido de palavras");
        };

        assert_eq!(theme, "Animais brasileiros");
        assert_eq!(previously_used.len(), 2);
        assert_eq!(room.players[0].score, 0);
    }

    #[test]
    fn continuing_with_a_new_theme_resets_the_used_words() {
        let mut room = room_with(2);
        let effect = start_game(&mut room).expect("partida iniciada");
        let SideEffect::GenerateWords { generation_id, .. } = effect else {
            panic!("esperava pedido de palavras");
        };
        apply_generated_words(&mut room, generation_id, words(2), None);
        end_game(&mut room);

        let effect = continue_game(
            &mut room,
            ContinueMode::NewTheme,
            Some("Filmes de terror".into()),
        )
        .expect("continuação aceita");

        let SideEffect::GenerateWords {
            previously_used,
            theme,
            ..
        } = effect
        else {
            panic!("esperava pedido de palavras");
        };

        assert_eq!(theme, "Filmes de terror");
        assert!(previously_used.is_empty());
        assert!(room.used_words_normalized.is_empty());
    }

    #[test]
    fn continuing_invalidates_a_refill_from_the_previous_game() {
        let mut room = room_with(2);
        room.status = RoomStatus::GameResults;
        room.word_generation_pending = true;
        room.generation_id = 7;
        room.word_queue.push_back("Palavra antiga".into());

        let effect = continue_game(&mut room, ContinueMode::NewTheme, Some("Tema novo".into()))
            .expect("continuação aceita");
        let SideEffect::GenerateWords { generation_id, .. } = effect else {
            panic!("esperava nova geração");
        };

        assert!(generation_id > 7);
        apply_generated_words(&mut room, 7, words(INITIAL_WORD_STOCK), None);
        assert_eq!(room.status, RoomStatus::GeneratingWords);
        assert!(room.word_queue.is_empty());
    }

    #[test]
    fn continuing_with_a_blank_new_theme_is_rejected() {
        let mut room = room_with(2);
        end_game(&mut room);

        assert!(continue_game(&mut room, ContinueMode::NewTheme, Some("   ".into())).is_none());
        assert!(continue_game(&mut room, ContinueMode::NewTheme, None).is_none());
    }

    #[test]
    fn colors_rematch_keeps_the_fixed_theme() {
        let mut room = room_with(2);
        room.settings.game_mode = GameMode::Colors;
        room.theme = "Tema adulterado".into();
        room.status = RoomStatus::GameResults;

        assert!(continue_game(&mut room, ContinueMode::NewTheme, Some("Animais".into())).is_none());
        assert_eq!(room.theme, colors::ROOM_THEME);
        assert_eq!(room.status, RoomStatus::Playing);
    }

    #[test]
    fn leadership_moves_to_the_oldest_connected_player() {
        let mut room = room_with(3);
        let leader = room.leader_id.clone();
        let heir = room.players[1].id.clone();

        remove_player(&mut room, &leader, "saiu da sala.");

        assert_eq!(room.leader_id, heir);
        assert_eq!(room.players.len(), 2);
    }

    #[test]
    fn a_disconnected_player_is_dropped_after_the_grace_period() {
        let mut room = room_with(2);
        let victim = room.players[1].id.clone();
        let config = Config::from_env();

        mark_disconnected(&mut room, &victim, config.player_reconnect_grace);
        assert!(!room.player(&victim).expect("jogador").connected);

        // Ainda dentro da tolerância.
        tick(&mut room, &config);
        assert!(room.player(&victim).is_some());

        // Força o vencimento da tolerância.
        if let Some(player) = room.player_mut(&victim) {
            player.disconnected_at =
                Some(Instant::now() - config.player_reconnect_grace - Duration::from_secs(1));
        }
        tick(&mut room, &config);

        assert!(room.player(&victim).is_none());
    }

    /// Deixa o jogador sair pela expiração da tolerância, como o `tick` faria.
    fn drop_after_grace(room: &mut Room, player_id: &str, config: &Config) {
        mark_disconnected(room, player_id, config.player_reconnect_grace);
        if let Some(player) = room.player_mut(player_id) {
            player.disconnected_at =
                Some(Instant::now() - config.player_reconnect_grace - Duration::from_secs(1));
        }
        tick(room, config);
    }

    #[test]
    fn a_second_tab_takes_over_without_knocking_the_player_offline() {
        let mut room = room_with(2);
        let config = Config::from_env();
        let player_id = room.players[1].id.clone();

        // Primeira aba conecta, segunda aba assume a mesma sessão.
        room.player_mut(&player_id)
            .expect("jogador")
            .connection_epoch = 1;
        room.player_mut(&player_id).expect("jogador").connected = true;
        room.player_mut(&player_id)
            .expect("jogador")
            .connection_epoch = 2;

        // A aba antiga morre e tenta declarar a queda com o epoch vencido.
        let acted =
            mark_disconnected_if_current(&mut room, &player_id, 1, config.player_reconnect_grace);

        assert!(!acted, "a conexão antiga não manda mais na sessão");
        assert!(
            room.player(&player_id).expect("jogador").connected,
            "o jogador continua online pela aba nova"
        );

        // Já a aba vigente derruba normalmente.
        let acted =
            mark_disconnected_if_current(&mut room, &player_id, 2, config.player_reconnect_grace);

        assert!(acted);
        assert!(!room.player(&player_id).expect("jogador").connected);
    }

    #[test]
    fn a_dropped_player_comes_back_with_the_score_intact() {
        let mut room = room_with(3);
        let config = Config::from_env();
        let victim = room.players[1].id.clone();
        let token = room.players[1].session_token.clone();
        let nickname = room.players[1].nickname.clone();
        room.player_mut(&victim).expect("jogador").score = 60;

        drop_after_grace(&mut room, &victim, &config);
        assert!(
            room.player(&victim).is_none(),
            "saiu da lista durante a queda"
        );

        let reclaimed = reclaim_seat(&mut room, &token).expect("assento reivindicado");

        assert_eq!(reclaimed, victim, "mantém o mesmo id de jogador");
        let player = room.player(&victim).expect("jogador de volta");
        assert_eq!(player.score, 60);
        assert_eq!(player.nickname, nickname);
        assert!(room.turn_order.contains(&victim), "volta ao rodízio");
        assert!(room.reserved_seats.is_empty(), "assento consumido");
    }

    #[test]
    fn only_the_original_session_token_claims_the_seat() {
        let mut room = room_with(3);
        let config = Config::from_env();
        let victim = room.players[1].id.clone();
        room.player_mut(&victim).expect("jogador").score = 45;

        drop_after_grace(&mut room, &victim, &config);

        assert!(reclaim_seat(&mut room, "token-de-outra-pessoa").is_none());
        assert_eq!(room.reserved_seats.len(), 1, "o assento continua guardado");
    }

    #[test]
    fn leaving_on_purpose_does_not_reserve_a_seat() {
        let mut room = room_with(3);
        let quitter = room.players[1].id.clone();
        let token = room.players[1].session_token.clone();

        remove_player(&mut room, &quitter, "saiu da sala.");

        assert!(room.reserved_seats.is_empty());
        assert!(reclaim_seat(&mut room, &token).is_none());
    }

    #[test]
    fn a_full_room_refuses_the_returning_player() {
        let mut room = room_with(3);
        let config = Config::from_env();
        let victim = room.players[1].id.clone();
        let token = room.players[1].session_token.clone();

        drop_after_grace(&mut room, &victim, &config);
        // A vaga liberada foi ocupada enquanto o jogador estava fora.
        room.settings.max_players = room.players.len();

        assert!(reclaim_seat(&mut room, &token).is_none());
    }

    #[test]
    fn a_seat_kept_for_too_long_expires() {
        let mut room = room_with(3);
        let config = Config::from_env();
        let victim = room.players[1].id.clone();
        let token = room.players[1].session_token.clone();

        drop_after_grace(&mut room, &victim, &config);
        room.reserved_seats[0].reserved_at =
            Instant::now() - RESERVED_SEAT_TTL - Duration::from_secs(1);

        assert!(reclaim_seat(&mut room, &token).is_none());

        tick(&mut room, &config);
        assert!(
            room.reserved_seats.is_empty(),
            "o ticker limpa o assento vencido"
        );
    }

    #[test]
    fn the_round_ends_when_the_drawer_never_comes_back() {
        let mut room = room_with(2);
        let config = Config::from_env();

        let effect = start_game(&mut room).expect("partida iniciada");
        let SideEffect::GenerateWords { generation_id, .. } = effect else {
            panic!("esperava pedido de palavras");
        };
        apply_generated_words(&mut room, generation_id, words(2), None);
        choose_first_word(&mut room);

        let drawer = room.drawer_id().cloned().expect("desenhista");
        mark_disconnected(&mut room, &drawer, config.player_reconnect_grace);

        if let Some(round) = room.round.as_mut() {
            round.drawer_grace_until = Some(now_ms().saturating_sub(1));
        }
        tick(&mut room, &config);

        assert_eq!(room.status, RoomStatus::RoundResults);
    }

    #[test]
    fn an_empty_room_is_removed_immediately() {
        let mut room = room_with(1);
        let only = room.players[0].id.clone();
        remove_player(&mut room, &only, "saiu da sala.");

        let effects = tick(&mut room, &Config::from_env());

        assert!(matches!(effects.as_slice(), [SideEffect::RemoveRoom]));
        assert_eq!(room.status, RoomStatus::Finished);
    }

    /// Sala em rodada de desenho com a palavra "Tucano", pronta para palpites.
    fn room_mid_round() -> (Room, PlayerId) {
        let mut room = room_with(3);
        let effect = start_game(&mut room).expect("partida iniciada");
        let SideEffect::GenerateWords { generation_id, .. } = effect else {
            panic!("esperava pedido de palavras");
        };
        apply_generated_words(
            &mut room,
            generation_id,
            vec!["Tucano".into(), "Arara".into()],
            None,
        );
        choose_first_word(&mut room);

        let drawer = room.drawer_id().cloned().expect("desenhista");
        let guesser = room
            .players
            .iter()
            .find(|player| player.id != drawer)
            .map(|player| player.id.clone())
            .expect("palpiteiro");

        (room, guesser)
    }

    fn public_texts(room: &Room) -> Vec<String> {
        room.chat
            .iter()
            .map(|message| message.text.clone())
            .collect()
    }

    #[test]
    fn a_close_guess_never_reaches_the_public_chat() {
        let (mut room, guesser) = room_mid_round();
        let before = room.chat.len();

        handle_message(&mut room, &guesser, "tucanoo");

        assert_eq!(
            room.chat.len(),
            before,
            "o quase-acerto não pode ser público"
        );
        assert!(!public_texts(&room)
            .iter()
            .any(|text| text.contains("tucano")));
    }

    #[test]
    fn a_sentence_containing_the_word_never_reaches_the_public_chat() {
        let (mut room, guesser) = room_mid_round();
        let before = room.chat.len();

        handle_message(&mut room, &guesser, "acho que é um tucano galera");

        assert_eq!(room.chat.len(), before, "a frase entregaria a palavra");
    }

    #[test]
    fn an_ordinary_wrong_guess_still_shows_up_in_the_chat() {
        let (mut room, guesser) = room_mid_round();
        let before = room.chat.len();

        handle_message(&mut room, &guesser, "arara");

        assert_eq!(room.chat.len(), before + 1);
        assert!(public_texts(&room).contains(&"arara".to_string()));
    }

    #[test]
    fn a_retained_message_is_not_in_the_history_of_a_reconnecting_player() {
        let (mut room, guesser) = room_mid_round();
        handle_message(&mut room, &guesser, "tucanoo");

        // O histórico da sala é o que vai no snapshot de quem (re)conecta.
        assert!(!public_texts(&room)
            .iter()
            .any(|text| text.contains("tucano")));
    }

    #[test]
    fn the_drawer_cannot_leak_the_word_in_the_chat() {
        let mut room = room_with(2);
        let effect = start_game(&mut room).expect("partida iniciada");
        let SideEffect::GenerateWords { generation_id, .. } = effect else {
            panic!("esperava pedido de palavras");
        };
        apply_generated_words(
            &mut room,
            generation_id,
            vec!["Tucano".into(), "Arara".into()],
            None,
        );
        choose_first_word(&mut room);

        let drawer = room.drawer_id().cloned().expect("desenhista");
        let before = room.chat.len();
        handle_message(&mut room, &drawer, "é um tucano gente");

        assert_eq!(room.chat.len(), before, "a mensagem não pode ir ao chat");
    }

    #[test]
    fn choices_are_private_validated_and_marked_used_when_offered() {
        let mut room = room_with(3);
        let drawer = room.players[0].id.clone();
        let other = room.players[1].id.clone();
        let (drawer_tx, mut drawer_rx) = tokio::sync::mpsc::unbounded_channel();
        let (other_tx, mut other_rx) = tokio::sync::mpsc::unbounded_channel();
        room.player_mut(&drawer).expect("desenhista").sink = Some(drawer_tx);
        room.player_mut(&other).expect("jogador").sink = Some(other_tx);

        let effect = start_game(&mut room).expect("partida iniciada");
        let SideEffect::GenerateWords {
            generation_id,
            amount,
            ..
        } = effect
        else {
            panic!("esperava geração");
        };
        assert_eq!(amount, INITIAL_WORD_STOCK);
        apply_generated_words(&mut room, generation_id, words(INITIAL_WORD_STOCK), None);

        let drawer_events: Vec<String> = std::iter::from_fn(|| drawer_rx.try_recv().ok()).collect();
        let other_events: Vec<String> = std::iter::from_fn(|| other_rx.try_recv().ok()).collect();
        assert!(drawer_events
            .iter()
            .any(|event| event.contains("\"type\":\"round.word_choices\"")));
        assert!(!other_events
            .iter()
            .any(|event| event.contains("\"type\":\"round.word_choices\"")));
        let public_start = other_events
            .iter()
            .find(|event| event.contains("\"type\":\"round.started\""))
            .expect("início público");
        assert!(!public_start.contains("\"choices\""));
        assert!(!public_start.contains("\"wordLength\""));
        assert!(!public_start.contains("\"wordPattern\""));
        assert!(!public_start.contains("\"endsAt\""));

        assert_eq!(room.used_words, vec!["Palavra0", "Palavra1"]);
        let round_id = room.round.as_ref().expect("rodada").id.clone();
        assert_eq!(
            choose_word(&mut room, &other, &round_id, 0),
            Err(("not_drawer", "Só o desenhista pode escolher a palavra."))
        );
        assert_eq!(
            choose_word(&mut room, &drawer, &round_id, 2),
            Err(("invalid_choice", "Escolha uma das duas palavras."))
        );
    }

    #[test]
    fn expired_choice_consumes_both_words_and_moves_to_the_next_drawer() {
        let mut room = room_with(2);
        let first_drawer = room.players[0].id.clone();
        let second_drawer = room.players[1].id.clone();
        let effect = start_game(&mut room).expect("partida iniciada");
        let SideEffect::GenerateWords { generation_id, .. } = effect else {
            panic!("esperava geração");
        };
        apply_generated_words(&mut room, generation_id, words(12), None);
        assert_eq!(room.drawer_id(), Some(&first_drawer));

        room.round.as_mut().expect("rodada").choice_ends_at = Some(now_ms().saturating_sub(1));
        tick(&mut room, &Config::from_env());

        assert_eq!(room.round_number, 2);
        assert_eq!(room.drawer_id(), Some(&second_drawer));
        assert_eq!(
            room.used_words,
            vec!["Palavra0", "Palavra1", "Palavra2", "Palavra3"]
        );
        assert!(room
            .word_queue
            .iter()
            .all(|word| !matches!(word.as_str(), "Palavra0" | "Palavra1")));
    }

    #[test]
    fn reconnecting_drawer_receives_the_current_private_state() {
        use crate::websocket::events::send_private_round_state;

        let mut room = room_with(2);
        let drawer = room.players[0].id.clone();
        let effect = start_game(&mut room).expect("partida iniciada");
        let SideEffect::GenerateWords { generation_id, .. } = effect else {
            panic!("esperava geração");
        };
        apply_generated_words(&mut room, generation_id, words(4), None);

        let (tx, mut rx) = tokio::sync::mpsc::unbounded_channel();
        room.player_mut(&drawer).expect("desenhista").sink = Some(tx);
        send_private_round_state(&room, &drawer);
        let choosing = rx.try_recv().expect("opções reenviadas");
        assert!(choosing.contains("\"type\":\"round.word_choices\""));

        choose_first_word(&mut room);
        send_private_round_state(&room, &drawer);
        let drawing = std::iter::from_fn(|| rx.try_recv().ok())
            .find(|event| event.contains("\"type\":\"round.secret_word\""))
            .expect("palavra reenviada");
        assert!(drawing.contains("\"type\":\"round.secret_word\""));
        assert!(drawing.contains("\"word\":\"Palavra0\""));
    }

    #[test]
    fn hints_follow_the_official_sequence_limit_and_permissions() {
        let mut room = room_with(3);
        let drawer = room.players[0].id.clone();
        let other = room.players[1].id.clone();
        let effect = start_game(&mut room).expect("partida iniciada");
        let SideEffect::GenerateWords { generation_id, .. } = effect else {
            panic!("esperava geração");
        };
        apply_generated_words(
            &mut room,
            generation_id,
            vec!["Tucano".into(), "Arara".into()],
            None,
        );
        choose_first_word(&mut room);
        let round_id = room.round.as_ref().expect("rodada").id.clone();

        assert!(request_hint(&mut room, &other, &round_id).is_err());
        request_hint(&mut room, &drawer, &round_id).expect("primeira dica");
        let round = room.round.as_ref().expect("rodada");
        assert_eq!(round.hints_given, 1);
        assert_eq!(round.round_value(), 9);
        assert_eq!(round.public_view("Drawer".into()).word_length, Some(6));
        assert_eq!(round.public_view("Drawer".into()).word_pattern, None);

        request_hint(&mut room, &drawer, &round_id).expect("segunda dica");
        let round = room.round.as_ref().expect("rodada");
        assert_eq!(round.pattern(), "T_____");
        assert_eq!(round.round_value(), 8);

        request_hint(&mut room, &drawer, &round_id).expect("terceira dica");
        assert_eq!(room.round.as_ref().expect("rodada").hints_given, 3);
        assert!(request_hint(&mut room, &drawer, &round_id).is_err());
    }

    #[test]
    fn clock_never_reveals_an_automatic_hint() {
        let mut room = room_with(2);
        let effect = start_game(&mut room).expect("partida iniciada");
        let SideEffect::GenerateWords { generation_id, .. } = effect else {
            panic!("esperava geração");
        };
        apply_generated_words(&mut room, generation_id, words(4), None);
        choose_first_word(&mut room);
        let now = now_ms();
        if let Some(round) = room.round.as_mut() {
            round.ends_at = Some(now + 60_000);
        }

        tick_round(&mut room, now + 45_000);
        assert_eq!(room.round.as_ref().expect("rodada").hints_given, 0);
        assert!(room
            .round
            .as_ref()
            .expect("rodada")
            .revealed_indices
            .is_empty());
    }

    #[test]
    fn hints_are_blocked_after_the_first_hit() {
        let mut room = room_with(3);
        let drawer = room.players[0].id.clone();
        let guesser = room.players[1].id.clone();
        let effect = start_game(&mut room).expect("partida iniciada");
        let SideEffect::GenerateWords { generation_id, .. } = effect else {
            panic!("esperava geração");
        };
        apply_generated_words(
            &mut room,
            generation_id,
            vec!["Tucano".into(), "Arara".into()],
            None,
        );
        choose_first_word(&mut room);
        let round_id = room.round.as_ref().expect("rodada").id.clone();
        handle_message(&mut room, &guesser, "Tucano");

        assert_eq!(room.round.as_ref().expect("rodada").correct.len(), 1);
        assert!(request_hint(&mut room, &drawer, &round_id).is_err());
    }

    #[test]
    fn guessers_and_drawer_score_by_hit_position() {
        let mut room = room_with(4);
        let drawer = room.players[0].id.clone();
        let guessers: Vec<PlayerId> = room.players[1..]
            .iter()
            .map(|player| player.id.clone())
            .collect();
        let effect = start_game(&mut room).expect("partida iniciada");
        let SideEffect::GenerateWords { generation_id, .. } = effect else {
            panic!("esperava geração");
        };
        apply_generated_words(
            &mut room,
            generation_id,
            vec!["Tucano".into(), "Arara".into()],
            None,
        );
        choose_first_word(&mut room);

        for guesser in &guessers {
            handle_message(&mut room, guesser, "Tucano");
        }

        assert_eq!(room.player(&guessers[0]).expect("primeiro").score, 10);
        assert_eq!(room.player(&guessers[1]).expect("segundo").score, 9);
        assert_eq!(room.player(&guessers[2]).expect("terceiro").score, 8);
        assert_eq!(room.player(&drawer).expect("desenhista").score, 15);
    }

    #[test]
    fn score_target_ends_drawing_and_exact_tie_favors_the_guesser() {
        let mut room = room_with(2);
        room.settings.score_target = 30;
        let drawer = room.players[0].id.clone();
        let guesser = room.players[1].id.clone();
        room.player_mut(&drawer).expect("desenhista").score = 19;
        room.player_mut(&guesser).expect("palpiteiro").score = 20;
        let effect = start_game(&mut room).expect("partida iniciada");
        let SideEffect::GenerateWords { generation_id, .. } = effect else {
            panic!("esperava geração");
        };
        apply_generated_words(
            &mut room,
            generation_id,
            vec!["Tucano".into(), "Arara".into()],
            None,
        );
        choose_first_word(&mut room);
        // start_game zera os placares; prepara a situação imediatamente antes
        // do acerto decisivo.
        room.player_mut(&drawer).expect("desenhista").score = 19;
        room.player_mut(&guesser).expect("palpiteiro").score = 20;

        handle_message(&mut room, &guesser, "Tucano");

        assert_eq!(room.player(&drawer).expect("desenhista").score, 30);
        assert_eq!(room.player(&guesser).expect("palpiteiro").score, 30);
        assert_eq!(room.winner_id.as_deref(), Some(guesser.as_str()));
        assert_eq!(room.status, RoomStatus::RoundResults);
        assert!(
            room.round.is_none(),
            "o desenho deve terminar imediatamente"
        );
        assert_eq!(room.scoreboard()[0].player_id, guesser);

        room.phase_ends_at = Some(now_ms().saturating_sub(1));
        tick(&mut room, &Config::from_env());
        assert_eq!(room.status, RoomStatus::GameResults);
    }

    #[test]
    fn refill_excludes_offered_and_queued_words() {
        let mut room = room_with(2);
        let effect = start_game(&mut room).expect("partida iniciada");
        let SideEffect::GenerateWords { generation_id, .. } = effect else {
            panic!("esperava geração");
        };
        apply_generated_words(&mut room, generation_id, words(INITIAL_WORD_STOCK), None);
        room.word_queue.truncate(7);

        let effect = maybe_refill_words(&mut room, now_ms()).expect("reposição solicitada");
        let SideEffect::GenerateWords {
            generation_id,
            amount,
            previously_used,
            ..
        } = effect
        else {
            panic!("esperava geração");
        };
        assert_eq!(amount, INITIAL_WORD_STOCK - 7);
        assert_eq!(previously_used.len(), 9);
        assert!(previously_used.contains(&"Palavra0".to_string()));
        assert!(previously_used.contains(&"Palavra8".to_string()));

        apply_generated_words(
            &mut room,
            generation_id,
            vec!["Palavra0".into(), "Palavra8".into(), "Inédita".into()],
            None,
        );
        assert_eq!(
            room.word_queue
                .iter()
                .filter(|word| word.as_str() == "Inédita")
                .count(),
            1
        );
        assert!(!room
            .word_queue
            .iter()
            .any(|word| word.as_str() == "Palavra0"));
    }

    fn colors_room(player_count: usize) -> Room {
        let mut room = room_with(player_count);
        room.settings.game_mode = GameMode::Colors;
        room
    }

    fn choose_first_color(room: &mut Room) -> crate::models::room::GameColor {
        let drawer = room.drawer_id().cloned().expect("desenhista");
        let round_id = room.round.as_ref().expect("rodada").id.clone();
        let selected = room
            .round
            .as_ref()
            .and_then(|round| round.colors.as_ref())
            .expect("estado Cores")
            .target_options[0];
        colors::choose_target_color(room, &drawer, &round_id, 0).expect("cor escolhida");
        selected
    }

    #[test]
    fn colors_game_starts_immediately_without_ai_or_secret_word() {
        let mut room = colors_room(3);

        assert!(start_game(&mut room).is_none());

        assert_eq!(room.status, RoomStatus::Playing);
        assert_eq!(room.round_number, 1);
        assert!(!room.word_generation_pending);
        assert!(room.word_queue.is_empty());
        let round = room.round.as_ref().expect("rodada");
        assert_eq!(round.phase, RoundPhase::Choosing);
        assert!(round.word.is_none());
        let colors = round.colors.as_ref().expect("estado Cores");
        assert_ne!(colors.target_options[0], colors.target_options[1]);
        assert_ne!(colors.allowed_drawing_color, colors.target_options[0]);
        assert_ne!(colors.allowed_drawing_color, colors.target_options[1]);
    }

    #[test]
    fn colors_choice_is_locked_and_starts_the_shared_drawing_phase() {
        let mut room = colors_room(2);
        start_game(&mut room);
        let drawer = room.drawer_id().cloned().expect("desenhista");
        let round_id = room.round.as_ref().expect("rodada").id.clone();
        let selected = choose_first_color(&mut room);

        let round = room.round.as_ref().expect("rodada");
        assert_eq!(round.phase, RoundPhase::Drawing);
        assert_eq!(round.word.as_deref(), Some(colors::label(selected)));
        assert!(round.ends_at.is_some());
        assert_eq!(
            colors::choose_target_color(&mut room, &drawer, &round_id, 1),
            Err(("invalid_round", "Esta escolha não está mais disponível."))
        );
        assert!(request_hint(&mut room, &drawer, &round_id).is_err());
    }

    #[test]
    fn colors_choice_is_automatic_after_the_official_deadline() {
        let mut room = colors_room(2);
        start_game(&mut room);
        room.round.as_mut().expect("rodada").choice_ends_at = Some(now_ms().saturating_sub(1));

        tick(&mut room, &Config::from_env());

        let round = room.round.as_ref().expect("rodada");
        assert_eq!(round.phase, RoundPhase::Drawing);
        assert!(round
            .colors
            .as_ref()
            .expect("estado Cores")
            .selected_target
            .is_some());
    }

    #[test]
    fn colors_guesses_accept_synonyms_and_use_classic_scoring() {
        use crate::models::room::GameColor;

        let mut room = colors_room(3);
        start_game(&mut room);
        let drawer = room.drawer_id().cloned().expect("desenhista");
        let guesser = room.players[1].id.clone();
        let round_id = room.round.as_ref().expect("rodada").id.clone();
        {
            let round = room.round.as_mut().expect("rodada");
            let colors = round.colors.as_mut().expect("estado Cores");
            colors.target_options = [GameColor::Purple, GameColor::Green];
        }
        colors::choose_target_color(&mut room, &drawer, &round_id, 0).expect("cor escolhida");

        handle_message(&mut room, &guesser, "  PÚRPURA ");

        assert_eq!(room.player(&guesser).expect("palpiteiro").score, 10);
        assert_eq!(room.player(&drawer).expect("desenhista").score, 11);
        assert_eq!(room.status, RoomStatus::Playing);
        assert_eq!(room.round.as_ref().expect("rodada").correct.len(), 1);
    }

    #[test]
    fn colors_drawer_cannot_reveal_spaced_or_inflected_answer() {
        use crate::models::room::GameColor;

        let mut room = colors_room(2);
        start_game(&mut room);
        let drawer = room.drawer_id().cloned().expect("desenhista");
        let round_id = room.round.as_ref().expect("rodada").id.clone();
        room.round
            .as_mut()
            .and_then(|round| round.colors.as_mut())
            .expect("estado Cores")
            .target_options = [GameColor::Red, GameColor::Blue];
        colors::choose_target_color(&mut room, &drawer, &round_id, 0).expect("cor escolhida");
        let before = room.chat.len();

        handle_message(&mut room, &drawer, "a cor é v e r m e l h a");

        assert_eq!(room.chat.len(), before);
    }

    #[test]
    fn colors_round_ends_when_every_guesser_hits_and_rotates_drawer() {
        let mut room = colors_room(3);
        start_game(&mut room);
        let first_drawer = room.drawer_id().cloned().expect("desenhista");
        let target = choose_first_color(&mut room);
        let answer = colors::accepted_guesses(target)[0];
        let guessers: Vec<_> = room
            .players
            .iter()
            .filter(|player| player.id != first_drawer)
            .map(|player| player.id.clone())
            .collect();

        for guesser in &guessers {
            handle_message(&mut room, guesser, answer);
        }
        assert_eq!(room.status, RoomStatus::RoundResults);

        room.phase_ends_at = Some(now_ms().saturating_sub(1));
        tick(&mut room, &Config::from_env());
        assert_eq!(room.status, RoomStatus::Playing);
        assert_ne!(room.drawer_id(), Some(&first_drawer));
    }

    #[test]
    fn colors_target_score_uses_the_classic_winner_flow() {
        let mut room = colors_room(2);
        room.settings.score_target = 30;
        start_game(&mut room);
        let drawer = room.drawer_id().cloned().expect("desenhista");
        let guesser = room
            .players
            .iter()
            .find(|player| player.id != drawer)
            .expect("palpiteiro")
            .id
            .clone();
        let target = choose_first_color(&mut room);
        room.player_mut(&guesser).expect("palpiteiro").score = 20;

        handle_message(&mut room, &guesser, colors::accepted_guesses(target)[0]);

        assert_eq!(room.winner_id.as_deref(), Some(guesser.as_str()));
        assert_eq!(room.status, RoomStatus::RoundResults);
        room.phase_ends_at = Some(now_ms().saturating_sub(1));
        tick(&mut room, &Config::from_env());
        assert_eq!(room.status, RoomStatus::GameResults);
        assert!(room.colors_game.is_none());
    }

    #[test]
    fn disconnected_colors_drawer_is_not_auto_selected() {
        let mut room = colors_room(2);
        start_game(&mut room);
        let drawer = room.drawer_id().cloned().expect("desenhista");
        mark_disconnected(
            &mut room,
            &drawer,
            Config::from_env().player_reconnect_grace,
        );
        room.round.as_mut().expect("rodada").choice_ends_at = Some(now_ms().saturating_sub(1));

        tick(&mut room, &Config::from_env());

        assert_eq!(
            room.round.as_ref().expect("rodada").phase,
            RoundPhase::Choosing
        );
        assert!(room
            .round
            .as_ref()
            .and_then(|round| round.colors.as_ref())
            .expect("estado Cores")
            .selected_target
            .is_none());
    }

    #[test]
    fn colors_round_time_limit_reveals_only_the_selected_pair() {
        let mut room = colors_room(2);
        let observer = room.players[1].id.clone();
        let (tx, mut rx) = tokio::sync::mpsc::unbounded_channel();
        room.player_mut(&observer).expect("observador").sink = Some(tx);
        start_game(&mut room);
        let selected = choose_first_color(&mut room);
        let allowed = room
            .round
            .as_ref()
            .and_then(|round| round.colors.as_ref())
            .expect("estado Cores")
            .allowed_drawing_color;
        while rx.try_recv().is_ok() {}
        room.round.as_mut().expect("rodada").ends_at = Some(now_ms().saturating_sub(1));

        tick(&mut room, &Config::from_env());

        assert_eq!(room.status, RoomStatus::RoundResults);
        let ended = std::iter::from_fn(|| rx.try_recv().ok())
            .find(|event| event.contains("\"type\":\"round.ended\""))
            .expect("resultado público");
        let selected_json = serde_json::to_string(&selected).expect("identificador serializável");
        let allowed_json = serde_json::to_string(&allowed).expect("identificador serializável");
        assert!(ended.contains(&format!("\"targetColor\":{selected_json}")));
        assert!(ended.contains(&format!("\"allowedDrawingColor\":{allowed_json}")));
        assert!(!ended.contains("targetOptions"));
    }

    #[test]
    fn colors_drawer_disconnect_during_drawing_uses_the_shared_grace_policy() {
        let mut room = colors_room(2);
        start_game(&mut room);
        choose_first_color(&mut room);
        let drawer = room.drawer_id().cloned().expect("desenhista");
        mark_disconnected(
            &mut room,
            &drawer,
            Config::from_env().player_reconnect_grace,
        );
        room.round.as_mut().expect("rodada").drawer_grace_until = Some(now_ms().saturating_sub(1));

        tick(&mut room, &Config::from_env());

        assert_eq!(room.status, RoomStatus::RoundResults);
        assert!(room.round.is_none());
    }

    #[test]
    fn colors_simultaneous_guesses_are_serialized_without_double_credit() {
        let mut room = colors_room(3);
        start_game(&mut room);
        let drawer = room.drawer_id().cloned().expect("desenhista");
        let target = choose_first_color(&mut room);
        let answer = colors::accepted_guesses(target)[0];
        let guessers: Vec<_> = room
            .players
            .iter()
            .filter(|player| player.id != drawer)
            .map(|player| player.id.clone())
            .collect();

        handle_message(&mut room, &guessers[0], answer);
        handle_message(&mut room, &guessers[1], answer);
        handle_message(&mut room, &guessers[0], answer);

        assert_eq!(room.player(&guessers[0]).expect("primeiro").score, 10);
        assert_eq!(room.player(&guessers[1]).expect("segundo").score, 9);
        assert_eq!(room.player(&drawer).expect("desenhista").score, 13);
        assert_eq!(room.status, RoomStatus::RoundResults);
    }

    #[test]
    fn finishing_a_colors_room_discards_its_ephemeral_state() {
        let mut room = colors_room(2);
        start_game(&mut room);
        assert!(room.colors_game.is_some());
        assert!(room.round.is_some());

        finish_room(&mut room, RoomClosedReason::LeaderFinished, "fim");

        assert!(room.colors_game.is_none());
        assert!(room.round.is_none());
        assert_eq!(room.status, RoomStatus::Finished);
    }

    fn custom_room(player_count: usize) -> Room {
        let mut room = room_with(player_count);
        room.settings.game_mode = GameMode::Custom;
        room.settings.custom.max_words_per_player = 3;
        room
    }

    fn start_custom_with(room: &mut Room, submissions: Vec<Vec<&str>>) {
        assert!(start_game(room).is_none());
        assert_eq!(room.status, RoomStatus::WordSubmission);
        let player_ids: Vec<_> = room
            .players
            .iter()
            .map(|player| player.id.clone())
            .collect();
        for (player_id, words) in player_ids.iter().zip(submissions) {
            custom::submit_words(
                room,
                player_id,
                words.into_iter().map(str::to_string).collect(),
            )
            .expect("palavras aceitas");
            custom::set_ready(room, player_id).expect("pronto");
        }
        assert!(custom::all_connected_ready(room));
        assert!(custom::finish_word_submission(room));
        begin_round(room);
        custom::start_drawing(room);
    }

    #[test]
    fn custom_game_starts_with_word_submission_without_ai() {
        let mut room = custom_room(2);

        assert!(start_game(&mut room).is_none());

        assert_eq!(room.status, RoomStatus::WordSubmission);
        assert!(!room.word_generation_pending);
        assert!(room.word_queue.is_empty());
        assert!(room.phase_ends_at.is_some());
    }

    #[test]
    fn custom_preparation_finishes_when_every_connected_player_is_ready() {
        let mut room = custom_room(2);
        start_game(&mut room);
        let ids: Vec<_> = room
            .players
            .iter()
            .map(|player| player.id.clone())
            .collect();
        custom::submit_words(&mut room, &ids[0], vec!["Aldia".into()]).expect("palavra");
        custom::set_ready(&mut room, &ids[0]).expect("primeiro pronto");
        assert!(!custom::all_connected_ready(&room));

        custom::submit_words(&mut room, &ids[1], vec!["Sir Alonne".into()]).expect("palavra");
        assert!(custom::set_ready(&mut room, &ids[1]).expect("segundo pronto"));
        assert!(custom::finish_word_submission(&mut room));
        begin_round(&mut room);

        assert_eq!(room.status, RoomStatus::Playing);
        assert_eq!(room.round_number, 1);
    }

    #[test]
    fn custom_preparation_finishes_automatically_at_sixty_seconds() {
        let mut room = custom_room(2);
        start_game(&mut room);
        let first = room.players[0].id.clone();
        custom::submit_words(&mut room, &first, vec!["Aldia".into()]).expect("rascunho salvo");
        room.phase_ends_at = Some(now_ms().saturating_sub(1));

        tick(&mut room, &Config::from_env());

        assert_eq!(room.status, RoomStatus::Playing);
        assert_eq!(room.drawer_id(), Some(&first));
    }

    #[test]
    fn custom_reveals_the_current_word_before_unlocking_the_board() {
        let mut room = custom_room(2);
        start_game(&mut room);
        let ids: Vec<_> = room
            .players
            .iter()
            .map(|player| player.id.clone())
            .collect();
        custom::submit_words(&mut room, &ids[0], vec!["Aldia".into()]).expect("palavra");
        custom::set_ready(&mut room, &ids[0]).expect("primeiro pronto");
        custom::submit_words(&mut room, &ids[1], Vec::new()).expect("lista vazia");
        custom::set_ready(&mut room, &ids[1]).expect("segundo pronto");
        assert!(custom::finish_word_submission(&mut room));

        begin_round(&mut room);

        let preview = room.round.as_ref().expect("rodada em prévia");
        assert_eq!(preview.phase, RoundPhase::Starting);
        assert!(preview.choice_ends_at.is_some());
        assert!(preview.ends_at.is_none());
        let public_json = serde_json::to_string(&preview.public_view(room.nickname_of(&ids[0])))
            .expect("rodada pública");
        assert!(!public_json.contains("Aldia"));

        room.round
            .as_mut()
            .expect("rodada em prévia")
            .choice_ends_at = Some(now_ms().saturating_sub(1));
        tick(&mut room, &Config::from_env());

        let drawing = room.round.as_ref().expect("rodada liberada");
        assert_eq!(drawing.phase, RoundPhase::Drawing);
        assert!(drawing.choice_ends_at.is_none());
        assert!(drawing.ends_at.is_some());
    }

    #[test]
    fn custom_player_may_submit_fewer_words_or_none() {
        let mut room = custom_room(2);
        start_custom_with(&mut room, vec![vec!["Aldia"], vec![]]);

        let only_drawer = room.players[0].id.clone();
        assert_eq!(room.turn_order, vec![only_drawer.clone()]);
        assert_eq!(room.drawer_id(), Some(&only_drawer));
    }

    #[test]
    fn custom_rejects_words_above_the_limit_and_locks_ready_lists() {
        let mut room = custom_room(2);
        room.settings.custom.max_words_per_player = 2;
        start_game(&mut room);
        let player = room.players[0].id.clone();

        assert!(custom::submit_words(
            &mut room,
            &player,
            vec!["Aldia".into(), "Sir Alonne".into(), "Vendrick".into()]
        )
        .is_err());

        custom::submit_words(&mut room, &player, vec!["Aldia".into()]).expect("palavra");
        custom::set_ready(&mut room, &player).expect("pronto");
        assert!(custom::submit_words(&mut room, &player, vec!["Vendrick".into()]).is_err());
    }

    #[test]
    fn custom_shuffle_and_future_words_never_enter_the_public_round() {
        let mut room = custom_room(2);
        start_custom_with(
            &mut room,
            vec![vec!["Aldia", "Sir Alonne", "Vendrick"], vec![]],
        );
        let drawer = room.players[0].id.clone();
        let stored = room
            .custom_game
            .as_ref()
            .and_then(|custom| custom.words_by_player.get(&drawer))
            .expect("fila privada");
        assert_ne!(stored.words, stored.shuffled_words);
        assert_eq!(stored.current_word_index, 1);

        let public = room
            .round
            .as_ref()
            .expect("rodada")
            .public_view(room.nickname_of(&drawer));
        let json = serde_json::to_string(&public).expect("json público");
        assert!(!json.contains(&stored.shuffled_words[0]));
        assert!(!json.contains(&stored.shuffled_words[1]));
        assert!(room.word_submission_view(&drawer).is_none());
    }

    #[test]
    fn custom_uses_each_players_private_queue_in_rotating_order() {
        let mut room = custom_room(2);
        let first = room.players[0].id.clone();
        let second = room.players[1].id.clone();
        start_custom_with(
            &mut room,
            vec![vec!["Aldia", "Vendrick"], vec!["Sir Alonne"]],
        );
        assert_eq!(room.drawer_id(), Some(&first));

        end_round(&mut room, RoundEndReason::TimeUp);
        custom::finalize_topic_vote(&mut room);
        begin_round(&mut room);
        assert_eq!(room.drawer_id(), Some(&second));

        end_round(&mut room, RoundEndReason::TimeUp);
        custom::finalize_topic_vote(&mut room);
        begin_round(&mut room);
        assert_eq!(room.drawer_id(), Some(&first));
    }

    #[test]
    fn custom_returns_safely_to_lobby_when_nobody_submits_words() {
        let mut room = custom_room(2);
        start_game(&mut room);
        room.phase_ends_at = Some(now_ms().saturating_sub(1));

        tick(&mut room, &Config::from_env());

        assert_eq!(room.status, RoomStatus::Waiting);
        assert!(room.round.is_none());
        assert!(room.custom_game.is_none());
    }

    #[test]
    fn duplicate_topic_vote_is_rejected_and_no_majority_keeps_scores() {
        let mut room = custom_room(3);
        start_custom_with(&mut room, vec![vec!["Aldia"], vec![], vec![]]);
        let voters: Vec<_> = room
            .players
            .iter()
            .map(|player| player.id.clone())
            .collect();
        let drawer = room.drawer_id().cloned().expect("desenhista");
        room.player_mut(&drawer).expect("jogador").score = 7;
        end_round(&mut room, RoundEndReason::TimeUp);
        let round_id = room.topic_vote_view().expect("votação").round_id;

        custom::submit_topic_vote(&mut room, &voters[0], &round_id, true).expect("voto");
        assert!(custom::submit_topic_vote(&mut room, &voters[0], &round_id, true).is_err());
        custom::submit_topic_vote(&mut room, &voters[1], &round_id, false).expect("voto");
        assert!(
            custom::submit_topic_vote(&mut room, &voters[2], &round_id, false).expect("voto final")
        );

        assert_eq!(custom::finalize_topic_vote(&mut room), AfterVote::EndGame);
        assert_eq!(room.player(&drawer).expect("jogador").score, 7);
    }

    #[test]
    fn approved_topic_vote_removes_only_drawer_round_points_and_adds_ten() {
        let mut room = custom_room(2);
        start_custom_with(&mut room, vec![vec!["Aldia"], vec![]]);
        let drawer = room.drawer_id().cloned().expect("desenhista");
        room.player_mut(&drawer).expect("jogador").score = 5;
        {
            let round = room.round.as_mut().expect("rodada");
            round.drawer_points = 3;
        }
        end_round(&mut room, RoundEndReason::TimeUp);
        let vote = room.topic_vote_view().expect("votação");
        let voters: Vec<_> = room
            .players
            .iter()
            .map(|player| player.id.clone())
            .collect();
        for voter in voters {
            custom::submit_topic_vote(&mut room, &voter, &vote.round_id, true).expect("voto");
        }

        assert_eq!(custom::finalize_topic_vote(&mut room), AfterVote::EndGame);
        assert_eq!(room.player(&drawer).expect("jogador").score, -8);
        custom::finalize_topic_vote(&mut room);
        assert_eq!(
            room.player(&drawer).expect("jogador").score,
            -8,
            "a penalidade não pode ser aplicada duas vezes"
        );
    }

    #[test]
    fn topic_penalty_is_processed_before_the_target_winner() {
        let mut room = custom_room(2);
        room.settings.score_target = 30;
        start_custom_with(&mut room, vec![vec!["Aldia", "Vendrick"], vec![]]);
        let drawer = room.drawer_id().cloned().expect("desenhista");
        room.player_mut(&drawer).expect("jogador").score = 30;
        {
            let round = room.round.as_mut().expect("rodada");
            round.drawer_points = 11;
            round.target_winner_id = Some(drawer.clone());
        }
        end_round(&mut room, RoundEndReason::ScoreTarget);
        let vote = room.topic_vote_view().expect("votação");
        let voters: Vec<_> = room
            .players
            .iter()
            .map(|player| player.id.clone())
            .collect();
        for voter in voters {
            custom::submit_topic_vote(&mut room, &voter, &vote.round_id, true).expect("voto");
        }

        assert_eq!(custom::finalize_topic_vote(&mut room), AfterVote::NextRound);
        assert_eq!(room.player(&drawer).expect("jogador").score, 9);
        assert!(room.winner_id.is_none());
    }

    #[test]
    fn custom_target_winner_is_confirmed_after_a_rejected_report() {
        let mut room = custom_room(2);
        room.settings.score_target = 30;
        start_custom_with(&mut room, vec![vec!["Aldia"], vec![]]);
        let drawer = room.drawer_id().cloned().expect("desenhista");
        room.player_mut(&drawer).expect("jogador").score = 30;
        room.round.as_mut().expect("rodada").target_winner_id = Some(drawer.clone());
        end_round(&mut room, RoundEndReason::ScoreTarget);
        let vote = room.topic_vote_view().expect("votação");
        let voters: Vec<_> = room
            .players
            .iter()
            .map(|player| player.id.clone())
            .collect();
        for voter in voters {
            custom::submit_topic_vote(&mut room, &voter, &vote.round_id, false).expect("resposta");
        }

        assert_eq!(custom::finalize_topic_vote(&mut room), AfterVote::EndGame);
        assert_eq!(room.winner_id, Some(drawer));
    }

    #[test]
    fn custom_exhaustion_picks_the_high_score_and_all_tied_winners() {
        let mut room = custom_room(2);
        start_custom_with(&mut room, vec![vec!["Aldia"], vec![]]);
        let second = room.players[1].id.clone();
        room.player_mut(&second).expect("jogador").score = 4;
        end_round(&mut room, RoundEndReason::TimeUp);
        assert_eq!(custom::finalize_topic_vote(&mut room), AfterVote::EndGame);
        assert_eq!(room.winner_ids, vec![second]);

        let mut tied = custom_room(2);
        start_custom_with(&mut tied, vec![vec!["Aldia"], vec![]]);
        end_round(&mut tied, RoundEndReason::TimeUp);
        assert_eq!(custom::finalize_topic_vote(&mut tied), AfterVote::EndGame);
        assert_eq!(tied.winner_ids.len(), 2);
    }

    #[test]
    fn disconnect_during_custom_preparation_can_release_the_ready_players() {
        let mut room = custom_room(2);
        start_game(&mut room);
        let first = room.players[0].id.clone();
        let second = room.players[1].id.clone();
        custom::submit_words(&mut room, &first, vec!["Aldia".into()]).expect("palavra");
        custom::set_ready(&mut room, &first).expect("pronto");

        mark_disconnected(&mut room, &second, Duration::from_secs(20));

        assert_eq!(room.status, RoomStatus::Playing);
        assert_eq!(room.drawer_id(), Some(&first));
    }

    #[test]
    fn disconnect_during_custom_drawing_opens_the_official_vote_after_grace() {
        let mut room = custom_room(2);
        start_custom_with(&mut room, vec![vec!["Aldia"], vec![]]);
        let drawer = room.drawer_id().cloned().expect("desenhista");
        mark_disconnected(&mut room, &drawer, Duration::from_secs(20));
        room.round.as_mut().expect("rodada").drawer_grace_until = Some(now_ms().saturating_sub(1));

        tick(&mut room, &Config::from_env());

        assert_eq!(room.status, RoomStatus::TopicVote);
        assert!(room.topic_vote_view().is_some());
    }

    #[test]
    fn disconnected_drawers_cannot_escape_an_approved_penalty() {
        let mut room = custom_room(2);
        let config = Config::from_env();
        start_custom_with(&mut room, vec![vec!["Aldia"], vec![]]);
        let drawer = room.drawer_id().cloned().expect("desenhista");
        let token = room.player(&drawer).expect("jogador").session_token.clone();
        room.player_mut(&drawer).expect("jogador").score = 5;
        room.round.as_mut().expect("rodada").drawer_points = 3;
        mark_disconnected(&mut room, &drawer, config.player_reconnect_grace);
        room.player_mut(&drawer).expect("jogador").disconnected_at =
            Some(Instant::now() - config.player_reconnect_grace - Duration::from_secs(1));
        room.round.as_mut().expect("rodada").drawer_grace_until = Some(now_ms().saturating_sub(1));

        tick(&mut room, &config);
        let vote = room.topic_vote_view().expect("votação");
        let remaining = room.players[0].id.clone();
        custom::submit_topic_vote(&mut room, &remaining, &vote.round_id, true).expect("voto");
        custom::finalize_topic_vote(&mut room);

        let reclaimed = reclaim_seat(&mut room, &token).expect("assento");
        assert_eq!(room.player(&reclaimed).expect("jogador").score, -8);
    }
}
