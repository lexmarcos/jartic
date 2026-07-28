use std::time::{Duration, Instant};

use crate::{
    config::Config,
    game::{
        guesses::{dedupe_key, is_close_guess, is_correct_guess, reveals_word},
        round::{
            expected_reveals, next_drawer, pick_reveal_index, total_rounds, PREP_SECONDS,
            ROUND_RESULTS_SECONDS,
        },
        scoring::{DefaultScoring, DrawerScoreContext, GuesserScoreContext, ScoringStrategy},
    },
    models::{
        events::{ContinueMode, GuessOutcome, RoomClosedReason, RoundEndReason, ServerEvent},
        now_ms,
        player::PlayerId,
        room::{ActiveRound, ChatKind, ChatMessage, Room, RoomStatus, RoundHit, RoundPhase},
    },
};

pub const MIN_PLAYERS: usize = 2;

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

/// Prepara a partida e pede palavras à IA. Devolve `None` quando a sala não
/// está em um estado que permite iniciar.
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
    room.total_rounds = total_rounds(room.settings.cycles, room.turn_order.len());
    room.generation_error = None;
    room.status = RoomStatus::GeneratingWords;
    room.phase_ends_at = None;
    room.generation_id += 1;
    room.touch();

    broadcast_state(room);
    system_message(room, "Preparando os próximos desenhos...");

    tracing::info!(room_id = %room.id, rounds = room.total_rounds, "partida iniciada");

    Some(SideEffect::GenerateWords {
        generation_id: room.generation_id,
        theme: room.theme.clone(),
        amount: room.total_rounds as usize,
        language: room.settings.language.clone(),
        previously_used: room.used_words.clone(),
    })
}

/// Recebe as palavras geradas. Resultados com `generation_id` antigo são
/// descartados (a sala pode ter sido reiniciada ou encerrada nesse meio-tempo).
pub fn apply_generated_words(
    room: &mut Room,
    generation_id: u64,
    words: Vec<String>,
    warning: Option<String>,
) {
    if room.generation_id != generation_id || room.status != RoomStatus::GeneratingWords {
        tracing::debug!(room_id = %room.id, "resultado de IA obsoleto descartado");
        return;
    }

    for word in &words {
        room.used_words_normalized.insert(dedupe_key(word));
        room.used_words.push(word.clone());
    }
    room.word_queue = words.into_iter().collect();
    room.generation_error = None;
    room.status = RoomStatus::Playing;
    room.touch();

    if let Some(text) = warning {
        system_message(room, text);
    }

    room.broadcast(ServerEvent::GameStarted {
        total_rounds: room.total_rounds,
        server_time: now_ms(),
    });

    begin_round(room);
}

/// A IA falhou definitivamente: a sala volta para um estado em que o líder
/// pode tentar de novo.
pub fn fail_generation(room: &mut Room, generation_id: u64, message: String) {
    if room.generation_id != generation_id || room.status != RoomStatus::GeneratingWords {
        return;
    }

    room.generation_error = Some(message.clone());
    room.status = RoomStatus::Waiting;
    room.phase_ends_at = None;
    broadcast_state(room);
    system_message(room, message);
    tracing::warn!(room_id = %room.id, "geração de palavras falhou");
}

// ---------------------------------------------------------------------------
// Rodadas
// ---------------------------------------------------------------------------

pub fn begin_round(room: &mut Room) {
    if room.round_number >= room.total_rounds {
        end_game(room);
        return;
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

    let Some(word) = room.word_queue.pop_front() else {
        system_message(room, "As palavras acabaram. Encerrando a partida.");
        end_game(room);
        return;
    };

    for player in room.players.iter_mut() {
        player.has_guessed = false;
        player.round_score = 0;
    }

    let now = now_ms();
    let prep_ends_at = now + PREP_SECONDS * 1000;
    let ends_at = prep_ends_at + room.settings.round_duration_seconds as u64 * 1000;

    room.round_number += 1;
    room.status = RoomStatus::Playing;
    room.phase_ends_at = None;
    room.round = Some(ActiveRound {
        id: uuid::Uuid::new_v4().to_string(),
        number: room.round_number,
        drawer_id: drawer_id.clone(),
        word,
        phase: RoundPhase::Preparing,
        prep_ends_at,
        ends_at,
        duration_seconds: room.settings.round_duration_seconds,
        strokes: Vec::new(),
        total_points: 0,
        correct: Vec::new(),
        revealed_indices: Vec::new(),
        drawer_grace_until: None,
    });
    room.touch();

    let drawer_name = room.nickname_of(&drawer_id);
    let (public_round, round_id, secret) = {
        let round = room.round.as_ref().expect("rodada recém-criada");
        (
            round.public_view(drawer_name.clone()),
            round.id.clone(),
            round.word.clone(),
        )
    };

    room.broadcast(ServerEvent::RoundStarted {
        round: public_round,
        players: room.public_players(),
        server_time: now_ms(),
    });
    room.send_to(
        &drawer_id,
        ServerEvent::SecretWord {
            round_id,
            word: secret,
        },
    );

    // A palavra jamais aparece em log de rodada.
    tracing::info!(
        room_id = %room.id,
        round = room.round_number,
        total = room.total_rounds,
        "rodada iniciada"
    );
}

pub fn end_round(room: &mut Room, reason: RoundEndReason) {
    let Some(round) = room.round.take() else {
        return;
    };

    let guessers = room
        .players
        .iter()
        .filter(|player| player.id != round.drawer_id)
        .count();

    let drawer_points = SCORING.calculate_drawer_score(DrawerScoreContext {
        correct_count: round.correct.len(),
        total_guessers: guessers,
        round_duration_seconds: round.duration_seconds,
    });

    if let Some(drawer) = room.player_mut(&round.drawer_id) {
        drawer.score += drawer_points;
        drawer.round_score += drawer_points;
    }

    room.status = RoomStatus::RoundResults;
    room.phase_ends_at = Some(now_ms() + ROUND_RESULTS_SECONDS * 1000);
    room.touch();

    let drawer_name = room.nickname_of(&round.drawer_id);
    room.broadcast(ServerEvent::RoundEnded {
        round_id: round.id.clone(),
        reason,
        word: round.word.clone(),
        drawer_id: round.drawer_id.clone(),
        drawer_name,
        drawer_points,
        hits: round.correct.clone(),
        scoreboard: room.scoreboard(),
        next_phase_ends_at: room.phase_ends_at.unwrap_or_else(now_ms),
        server_time: now_ms(),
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

    let scoreboard = room.scoreboard();
    let podium: Vec<_> = scoreboard.iter().take(3).cloned().collect();

    room.broadcast(ServerEvent::GameEnded {
        podium,
        scoreboard,
        decision_ends_at: room.phase_ends_at.unwrap_or_else(now_ms),
        server_time: now_ms(),
    });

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

    if mode == ContinueMode::NewTheme {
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
        .map(|round| round.word.clone())
        .unwrap_or_default();

    // Desenhista e quem já acertou continuam conversando, mas não podem
    // entregar a resposta.
    if is_drawer || already_guessed {
        if reveals_word(text, &secret) {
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

    if is_correct_guess(text, &secret) {
        register_correct_guess(room, player_id, &author_name);
        return;
    }

    // Um palpite quase certo entrega a resposta tanto quanto o certo: quem lê
    // "tucan" no chat descobre a palavra. Some do público, volta só ao autor.
    if is_close_guess(text, &secret) {
        block_message(room, player_id, &author_name, text, GuessOutcome::Close);
        return;
    }

    // Mesma proteção para a frase que contém a palavra sem ser um palpite
    // exato ("acho que é um tucano").
    if reveals_word(text, &secret) {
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
    let now = now_ms();
    let (points, position) = {
        let Some(round) = room.round.as_ref() else {
            return;
        };
        let remaining_ms = round.ends_at.saturating_sub(now);
        let position = round.correct.len() as u32 + 1;
        let points = SCORING.calculate_guesser_score(GuesserScoreContext {
            remaining_ms,
            round_duration_seconds: round.duration_seconds,
            position,
            total_guessers: room.players.len().saturating_sub(1),
        });
        (points, position)
    };

    if let Some(player) = room.player_mut(player_id) {
        player.has_guessed = true;
        player.score += points;
        player.round_score += points;
    }

    if let Some(round) = room.round.as_mut() {
        round.correct.push(RoundHit {
            player_id: player_id.to_string(),
            nickname: author_name.to_string(),
            points,
            position,
        });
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

    if room.eligible_guessers() == 0 {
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

    tracing::info!(room_id = %room.id, "jogador desconectado");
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
        end_round(room, RoundEndReason::DrawerLeft);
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
        remove_player(room, &player_id, "saiu da sala.");
    }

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
        RoomStatus::Playing => tick_round(room, now),
        RoomStatus::RoundResults if phase_deadline_passed(room, now) => {
            room.phase_ends_at = None;
            if room.round_number >= room.total_rounds {
                end_game(room);
            } else {
                begin_round(room);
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

    effects
}

/// A fase atual já passou do prazo enviado ao cliente?
fn phase_deadline_passed(room: &Room, now: u64) -> bool {
    room.phase_ends_at.is_some_and(|deadline| now >= deadline)
}

fn tick_round(room: &mut Room, now: u64) {
    // Copiamos os prazos antes de mutar a sala para não manter empréstimos.
    let Some((phase, prep_ends_at, ends_at, drawer_grace_until)) =
        room.round.as_ref().map(|round| {
            (
                round.phase,
                round.prep_ends_at,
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
            end_round(room, RoundEndReason::DrawerLeft);
            return;
        }
    }

    if phase == RoundPhase::Preparing {
        if now >= prep_ends_at {
            if let Some(round) = room.round.as_mut() {
                round.phase = RoundPhase::Drawing;
            }
            let drawer_name = room
                .drawer_id()
                .cloned()
                .map(|id| room.nickname_of(&id))
                .unwrap_or_default();
            if let Some(round) = room.round.as_ref() {
                let public_round = round.public_view(drawer_name);
                room.broadcast(ServerEvent::RoundStarted {
                    round: public_round,
                    players: room.public_players(),
                    server_time: now_ms(),
                });
            }
        }
        return;
    }

    if now >= ends_at {
        end_round(room, RoundEndReason::TimeUp);
        return;
    }

    // Revelação progressiva de letras.
    let duration_ms = ends_at.saturating_sub(prep_ends_at);
    let elapsed_ms = now.saturating_sub(prep_ends_at);
    let expected = expected_reveals(elapsed_ms, duration_ms);

    while room
        .round
        .as_ref()
        .map(|round| round.revealed_indices.len() < expected)
        .unwrap_or(false)
    {
        let picked = room.round.as_ref().and_then(pick_reveal_index);
        let Some(index) = picked else { break };
        if let Some(round) = room.round.as_mut() {
            round.revealed_indices.push(index);
        }
        if let Some(round) = room.round.as_ref() {
            let event = ServerEvent::RoundHint {
                round_id: round.id.clone(),
                word_pattern: round.pattern(),
            };
            let drawer = round.drawer_id.clone();
            room.broadcast_except(&drawer, event);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{
        player::Player,
        room::{RoomSettings, RoomStatus},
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
                max_players: 8,
                cycles: 1,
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
            total_rounds: 0,
            phase_ends_at: None,
            last_activity: Instant::now(),
            decision_timeout_ms: 60_000,
            generation_id: 0,
            generation_error: None,
            chat: VecDeque::new(),
        }
    }

    fn words(count: usize) -> Vec<String> {
        (0..count).map(|index| format!("Palavra{index}")).collect()
    }

    #[test]
    fn start_game_requires_two_connected_players() {
        let mut room = room_with(1);
        assert!(start_game(&mut room).is_none());
        assert_eq!(room.status, RoomStatus::Waiting);
    }

    #[test]
    fn game_moves_from_waiting_to_playing_through_word_generation() {
        let mut room = room_with(2);

        let effect = start_game(&mut room).expect("partida iniciada");
        assert_eq!(room.status, RoomStatus::GeneratingWords);
        assert_eq!(room.total_rounds, 2);
        let SideEffect::GenerateWords { generation_id, .. } = effect else {
            panic!("esperava pedido de palavras");
        };

        apply_generated_words(&mut room, generation_id, words(2), None);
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
        apply_generated_words(&mut room, generation_id, words(2), None);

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
        apply_generated_words(&mut room, generation_id, vec!["Tucano".into()], None);

        // Pula a preparação para liberar palpites.
        if let Some(round) = room.round.as_mut() {
            round.phase = RoundPhase::Drawing;
            round.prep_ends_at = now_ms();
            round.ends_at = now_ms() + 60_000;
        }

        handle_message(&mut room, &guesser, "tucano");

        // Único palpiteiro acertou: a rodada fecha na hora.
        assert_eq!(room.status, RoomStatus::RoundResults);
        let score = room.player(&guesser).expect("jogador").score;
        assert!(score >= 900, "esperava pontuação alta, veio {score}");
    }

    #[test]
    fn wrong_guess_keeps_the_round_running() {
        let mut room = room_with(2);
        let guesser = room.players[1].id.clone();

        let effect = start_game(&mut room).expect("partida iniciada");
        let SideEffect::GenerateWords { generation_id, .. } = effect else {
            panic!("esperava pedido de palavras");
        };
        apply_generated_words(&mut room, generation_id, vec!["Tucano".into()], None);
        if let Some(round) = room.round.as_mut() {
            round.phase = RoundPhase::Drawing;
        }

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
    fn continuing_with_a_blank_new_theme_is_rejected() {
        let mut room = room_with(2);
        end_game(&mut room);

        assert!(continue_game(&mut room, ContinueMode::NewTheme, Some("   ".into())).is_none());
        assert!(continue_game(&mut room, ContinueMode::NewTheme, None).is_none());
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

    #[test]
    fn the_round_ends_when_the_drawer_never_comes_back() {
        let mut room = room_with(2);
        let config = Config::from_env();

        let effect = start_game(&mut room).expect("partida iniciada");
        let SideEffect::GenerateWords { generation_id, .. } = effect else {
            panic!("esperava pedido de palavras");
        };
        apply_generated_words(&mut room, generation_id, words(2), None);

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
        apply_generated_words(&mut room, generation_id, vec!["Tucano".into()], None);
        if let Some(round) = room.round.as_mut() {
            round.phase = RoundPhase::Drawing;
        }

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
        apply_generated_words(&mut room, generation_id, vec!["Tucano".into()], None);
        if let Some(round) = room.round.as_mut() {
            round.phase = RoundPhase::Drawing;
        }

        let drawer = room.drawer_id().cloned().expect("desenhista");
        let before = room.chat.len();
        handle_message(&mut room, &drawer, "é um tucano gente");

        assert_eq!(room.chat.len(), before, "a mensagem não pode ir ao chat");
    }
}
