use std::collections::{HashMap, HashSet};

use rand::seq::SliceRandom;

use crate::{
    game::{
        guesses::dedupe_key,
        round::{max_hints, ROUND_RESULTS_SECONDS, WORD_CHOICE_SECONDS},
    },
    models::{
        events::{RoundEndReason, ServerEvent},
        now_ms,
        player::PlayerId,
        room::{
            ActiveRound, CustomGameState, PlayerCustomWords, Room, RoomStatus, RoundPhase,
            RoundScoreTransaction, TopicVoteState,
        },
    },
};

pub const MIN_CUSTOM_WORD_LENGTH: usize = 2;
pub const MAX_CUSTOM_WORD_LENGTH: usize = 60;
pub const MIN_CUSTOM_WORDS_PER_PLAYER: usize = 1;
pub const MAX_CUSTOM_WORDS_PER_PLAYER: usize = 10;
pub const TOPIC_VOTE_SECONDS: u64 = ROUND_RESULTS_SECONDS;
/// Mantém no Custom a mesma janela que o Clássico oferece antes do desenho.
pub const WORD_PREVIEW_SECONDS: u64 = WORD_CHOICE_SECONDS;
pub const TOPIC_VIOLATION_PENALTY: i32 = 10;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AfterVote {
    NextRound,
    EndGame,
}

pub fn start_word_submission(room: &mut Room) {
    let ends_at = now_ms() + room.settings.custom.word_submission_duration_seconds as u64 * 1_000;
    let words_by_player = room
        .players
        .iter()
        .map(|player| (player.id.clone(), PlayerCustomWords::default()))
        .collect();

    room.custom_game = Some(CustomGameState {
        word_submission_ends_at: Some(ends_at),
        words_by_player,
        topic_vote: None,
    });
    room.status = RoomStatus::WordSubmission;
    room.phase_ends_at = Some(ends_at);
    room.touch();

    room.broadcast(ServerEvent::RoomStateChanged {
        status: room.status,
        status_label: room.status.label(),
        phase_ends_at: room.phase_ends_at,
        server_time: now_ms(),
    });
    send_submission_started(room);
}

fn send_submission_started(room: &Room) {
    for player in &room.players {
        if let Some(submission) = room.word_submission_view(&player.id) {
            room.send_to(
                &player.id,
                ServerEvent::WordSubmissionStarted {
                    submission,
                    server_time: now_ms(),
                },
            );
        }
    }
}

pub fn broadcast_submission_update(room: &Room) {
    let players = room
        .word_submission_view("")
        .map(|submission| submission.players)
        .unwrap_or_default();
    room.broadcast(ServerEvent::WordSubmissionUpdated {
        players,
        server_time: now_ms(),
    });
}

pub fn submit_words(
    room: &mut Room,
    player_id: &str,
    raw_words: Vec<String>,
) -> Result<(), (&'static str, String)> {
    if room.status != RoomStatus::WordSubmission {
        return Err((
            "word_submission_closed",
            "O tempo para cadastrar palavras já terminou.".into(),
        ));
    }
    if room
        .phase_ends_at
        .is_some_and(|deadline| now_ms() >= deadline)
    {
        return Err((
            "word_submission_closed",
            "O tempo para cadastrar palavras já terminou.".into(),
        ));
    }

    let max_words = room.settings.custom.max_words_per_player;
    let words = validate_words(raw_words, max_words)?;
    let custom = room.custom_game.as_mut().ok_or((
        "word_submission_closed",
        "A preparação não está mais disponível.".into(),
    ))?;
    let entry = custom
        .words_by_player
        .entry(player_id.to_string())
        .or_default();
    if entry.ready {
        return Err((
            "words_locked",
            "Suas palavras foram bloqueadas depois que você ficou pronto.".into(),
        ));
    }
    entry.words = words;
    room.touch();
    broadcast_submission_update(room);
    Ok(())
}

fn validate_words(
    raw_words: Vec<String>,
    max_words: usize,
) -> Result<Vec<String>, (&'static str, String)> {
    let mut words = Vec::new();
    let mut seen = HashSet::new();

    for raw in raw_words {
        let cleaned = raw
            .chars()
            .filter(|character| !character.is_control())
            .collect::<String>()
            .split_whitespace()
            .collect::<Vec<_>>()
            .join(" ");
        if cleaned.is_empty() {
            continue;
        }
        let length = cleaned.chars().count();
        if !(MIN_CUSTOM_WORD_LENGTH..=MAX_CUSTOM_WORD_LENGTH).contains(&length) {
            return Err((
                "invalid_custom_word",
                format!(
                    "Cada palavra deve ter entre {MIN_CUSTOM_WORD_LENGTH} e {MAX_CUSTOM_WORD_LENGTH} caracteres."
                ),
            ));
        }
        if !seen.insert(dedupe_key(&cleaned)) {
            return Err((
                "duplicate_custom_word",
                "Não repita a mesma palavra na sua lista.".into(),
            ));
        }
        words.push(cleaned);
    }

    if words.len() > max_words {
        return Err((
            "too_many_words",
            format!("Cadastre no máximo {max_words} palavras."),
        ));
    }
    Ok(words)
}

pub fn set_ready(room: &mut Room, player_id: &str) -> Result<bool, (&'static str, String)> {
    if room.status != RoomStatus::WordSubmission {
        return Err(("word_submission_closed", "A preparação já terminou.".into()));
    }
    let custom = room
        .custom_game
        .as_mut()
        .ok_or(("word_submission_closed", "A preparação já terminou.".into()))?;
    let entry = custom
        .words_by_player
        .entry(player_id.to_string())
        .or_default();
    if entry.ready {
        return Err(("already_ready", "Você já está pronto.".into()));
    }
    entry.ready = true;
    room.touch();
    broadcast_submission_update(room);
    Ok(all_connected_ready(room))
}

pub fn all_connected_ready(room: &Room) -> bool {
    if room.status != RoomStatus::WordSubmission {
        return false;
    }
    let Some(custom) = room.custom_game.as_ref() else {
        return false;
    };
    let mut has_connected = false;
    room.players
        .iter()
        .filter(|player| player.connected)
        .all(|player| {
            has_connected = true;
            custom
                .words_by_player
                .get(&player.id)
                .is_some_and(|entry| entry.ready)
        })
        && has_connected
}

/// Fecha a preparação, embaralha uma única vez e monta o rodízio elegível.
///
/// Retorna `false` quando ninguém cadastrou palavras e a sala voltou ao lobby.
pub fn finish_word_submission(room: &mut Room) -> bool {
    let Some(custom) = room.custom_game.as_mut() else {
        return false;
    };

    for entry in custom.words_by_player.values_mut() {
        entry.shuffled_words = shuffled_once(&entry.words);
        entry.current_word_index = 0;
    }

    room.turn_order = room
        .players
        .iter()
        .filter(|player| {
            custom
                .words_by_player
                .get(&player.id)
                .is_some_and(|entry| !entry.shuffled_words.is_empty())
        })
        .map(|player| player.id.clone())
        .collect();
    room.turn_cursor = 0;
    room.phase_ends_at = None;
    custom.word_submission_ends_at = None;

    if room.turn_order.is_empty() {
        room.custom_game = None;
        room.status = RoomStatus::Waiting;
        room.broadcast(ServerEvent::RoomStateChanged {
            status: room.status,
            status_label: room.status.label(),
            phase_ends_at: None,
            server_time: now_ms(),
        });
        room.broadcast(ServerEvent::error(
            "no_custom_words",
            "Ninguém cadastrou palavras. A partida voltou ao lobby.",
        ));
        return false;
    }

    room.status = RoomStatus::Playing;
    room.broadcast(ServerEvent::GameStarted {
        score_target: room.settings.score_target,
        server_time: now_ms(),
    });
    true
}

fn shuffled_once(words: &[String]) -> Vec<String> {
    let mut shuffled = words.to_vec();
    shuffled.shuffle(&mut rand::thread_rng());
    // Evita que uma lista com mais de uma palavra permaneça idêntica por acaso.
    if shuffled.len() > 1 && shuffled == words {
        shuffled.rotate_left(1);
    }
    shuffled
}

pub fn begin_round(room: &mut Room) -> bool {
    let Some(drawer_id) = next_drawer_with_words(room) else {
        return false;
    };
    let word = {
        let custom = room.custom_game.as_mut().expect("estado Custom ativo");
        let entry = custom
            .words_by_player
            .get_mut(&drawer_id)
            .expect("desenhista elegível tem palavras");
        let word = entry.shuffled_words[entry.current_word_index].clone();
        entry.current_word_index += 1;
        word
    };

    for player in room.players.iter_mut() {
        player.has_guessed = false;
        player.round_score = 0;
    }

    let now = now_ms();
    let preview_ends_at = now + WORD_PREVIEW_SECONDS * 1_000;
    room.round_number += 1;
    room.status = RoomStatus::Playing;
    room.phase_ends_at = None;
    room.round = Some(ActiveRound {
        id: uuid::Uuid::new_v4().to_string(),
        number: room.round_number,
        drawer_id: drawer_id.clone(),
        word: Some(word.clone()),
        word_choices: [String::new(), String::new()],
        phase: RoundPhase::Starting,
        choice_ends_at: Some(preview_ends_at),
        ends_at: None,
        duration_seconds: room.settings.round_duration_seconds,
        strokes: Vec::new(),
        total_points: 0,
        correct: Vec::new(),
        revealed_indices: Vec::new(),
        hints_given: 0,
        max_hints: max_hints(&word),
        drawer_points: 0,
        target_winner_id: None,
        drawer_grace_until: None,
        colors: None,
    });
    room.touch();

    let drawer_name = room.nickname_of(&drawer_id);
    let round = room.round.as_ref().expect("rodada Custom recém-criada");
    room.broadcast(ServerEvent::RoundStarted {
        round: round.public_view(drawer_name),
        players: room.public_players(),
        server_time: now,
    });
    room.send_to(
        &drawer_id,
        ServerEvent::SecretWord {
            round_id: round.id.clone(),
            word,
            max_hints: round.max_hints,
        },
    );
    true
}

/// Libera o quadro somente depois que a prévia privada da palavra termina.
///
/// A palavra não muda nesta transição: ela já foi retirada da fila embaralhada
/// no início da rodada e continua conhecida apenas pelo desenhista.
pub fn start_drawing(room: &mut Room) {
    let now = now_ms();
    let Some(round) = room.round.as_mut() else {
        return;
    };
    if round.phase != RoundPhase::Starting {
        return;
    }

    round.phase = RoundPhase::Drawing;
    round.choice_ends_at = None;
    round.ends_at = Some(now + round.duration_seconds as u64 * 1_000);

    let drawer_id = round.drawer_id.clone();
    let drawer_name = room.nickname_of(&drawer_id);
    let public_round = room
        .round
        .as_ref()
        .expect("rodada Custom ativa")
        .public_view(drawer_name);
    room.touch();
    room.broadcast(ServerEvent::RoundStarted {
        round: public_round,
        players: room.public_players(),
        server_time: now,
    });
}

fn next_drawer_with_words(room: &mut Room) -> Option<PlayerId> {
    if room.turn_order.is_empty() {
        return None;
    }
    for _ in 0..room.turn_order.len() {
        let candidate = room.turn_order[room.turn_cursor % room.turn_order.len()].clone();
        room.turn_cursor = (room.turn_cursor + 1) % room.turn_order.len();
        let connected = room
            .player(&candidate)
            .is_some_and(|player| player.connected);
        let has_words = room
            .custom_game
            .as_ref()
            .and_then(|custom| custom.words_by_player.get(&candidate))
            .is_some_and(|entry| entry.current_word_index < entry.shuffled_words.len());
        if connected && has_words {
            return Some(candidate);
        }
    }
    None
}

pub fn has_pending_drawings(room: &Room) -> bool {
    let Some(custom) = room.custom_game.as_ref() else {
        return false;
    };
    room.players.iter().any(|player| {
        custom
            .words_by_player
            .get(&player.id)
            .is_some_and(|entry| entry.current_word_index < entry.shuffled_words.len())
    })
}

pub fn open_topic_vote(room: &mut Room, round: ActiveRound, reason: RoundEndReason) {
    let ends_at = now_ms() + TOPIC_VOTE_SECONDS * 1_000;
    let eligible_voters: HashSet<_> = room
        .players
        .iter()
        .map(|player| player.id.clone())
        .collect();
    let required_reports = eligible_voters.len() / 2 + 1;
    let drawer_name = room.nickname_of(&round.drawer_id);
    let vote = TopicVoteState {
        round_id: round.id.clone(),
        accused_player_id: round.drawer_id.clone(),
        accused_player_name: drawer_name.clone(),
        word: round.word.clone().unwrap_or_default(),
        drawer_points: round.drawer_points,
        hits: round.correct.clone(),
        eligible_voters,
        responses: HashMap::new(),
        required_reports,
        ends_at,
        transaction: RoundScoreTransaction {
            round_id: round.id.clone(),
            player_id: round.drawer_id.clone(),
            points_earned_as_drawer: round.drawer_points,
            violation_penalty_applied: false,
        },
        target_winner_id: round.target_winner_id.clone(),
    };

    room.status = RoomStatus::TopicVote;
    room.phase_ends_at = Some(ends_at);
    room.touch();
    let view = vote.public_view();
    room.custom_game
        .as_mut()
        .expect("estado Custom ativo")
        .topic_vote = Some(vote);

    room.broadcast(ServerEvent::RoundEnded {
        round_id: round.id,
        reason,
        word: round.word.unwrap_or_default(),
        drawer_id: round.drawer_id,
        drawer_name,
        drawer_points: round.drawer_points,
        hits: round.correct,
        scoreboard: room.scoreboard(),
        next_phase_ends_at: ends_at,
        server_time: now_ms(),
        target_color: None,
        allowed_drawing_color: None,
    });
    room.broadcast(ServerEvent::TopicVoteStarted {
        vote: view,
        server_time: now_ms(),
    });
}

pub fn submit_topic_vote(
    room: &mut Room,
    player_id: &str,
    round_id: &str,
    report: bool,
) -> Result<bool, (&'static str, &'static str)> {
    if room.status != RoomStatus::TopicVote {
        return Err(("topic_vote_closed", "A votação já terminou."));
    }
    let custom = room
        .custom_game
        .as_mut()
        .ok_or(("topic_vote_closed", "A votação já terminou."))?;
    let vote = custom
        .topic_vote
        .as_mut()
        .ok_or(("topic_vote_closed", "A votação já terminou."))?;
    if vote.round_id != round_id {
        return Err(("invalid_topic_vote", "Este voto pertence a outra rodada."));
    }
    if now_ms() >= vote.ends_at {
        return Err(("topic_vote_closed", "A votação já terminou."));
    }
    if !vote.eligible_voters.contains(player_id) {
        return Err(("not_eligible_to_vote", "Você não participa desta votação."));
    }
    if vote.responses.contains_key(player_id) {
        return Err(("duplicate_topic_vote", "Você já respondeu nesta rodada."));
    }
    vote.responses.insert(player_id.to_string(), report);
    let complete = vote.responses.len() == vote.eligible_voters.len();
    let view = vote.public_view();
    room.touch();
    room.broadcast(ServerEvent::TopicVoteUpdated {
        vote: view,
        server_time: now_ms(),
    });
    Ok(complete)
}

pub fn finalize_topic_vote(room: &mut Room) -> AfterVote {
    let Some(mut vote) = room
        .custom_game
        .as_mut()
        .and_then(|custom| custom.topic_vote.take())
    else {
        return AfterVote::NextRound;
    };
    let report_count = vote
        .responses
        .values()
        .filter(|reported| **reported)
        .count();
    let approved = report_count >= vote.required_reports;

    if approved && !vote.transaction.violation_penalty_applied {
        let removed_points = vote.transaction.points_earned_as_drawer;
        let total_correction = removed_points + TOPIC_VIOLATION_PENALTY;
        let resulting_score = if let Some(drawer) = room.player_mut(&vote.transaction.player_id) {
            drawer.score -= total_correction;
            drawer.round_score -= total_correction;
            drawer.score
        } else if let Some(seat) = room
            .reserved_seats
            .iter_mut()
            .find(|seat| seat.player_id == vote.transaction.player_id)
        {
            seat.score -= total_correction;
            seat.score
        } else {
            0
        };
        vote.transaction.violation_penalty_applied = true;
        room.broadcast(ServerEvent::ScoreCorrected {
            round_id: vote.transaction.round_id.clone(),
            drawer_id: vote.transaction.player_id.clone(),
            drawer_name: vote.accused_player_name.clone(),
            removed_points,
            penalty_points: TOPIC_VIOLATION_PENALTY,
            resulting_score,
            scoreboard: room.scoreboard(),
            players: room.public_players(),
        });
    }

    room.broadcast(ServerEvent::TopicVoteFinished {
        round_id: vote.round_id.clone(),
        approved,
        report_count,
        required_reports: vote.required_reports,
        server_time: now_ms(),
    });
    room.phase_ends_at = None;

    let target = room.settings.score_target as i32;
    let target_winner = vote
        .target_winner_id
        .filter(|player_id| {
            room.player(player_id)
                .is_some_and(|player| player.score >= target)
        })
        .or_else(|| {
            room.scoreboard()
                .into_iter()
                .find(|entry| entry.score >= target)
                .map(|entry| entry.player_id)
        });
    if let Some(winner_id) = target_winner {
        room.winner_id = Some(winner_id.clone());
        room.winner_ids = vec![winner_id];
        return AfterVote::EndGame;
    }

    if !has_pending_drawings(room) {
        set_high_score_winners(room);
        return AfterVote::EndGame;
    }

    AfterVote::NextRound
}

fn set_high_score_winners(room: &mut Room) {
    let Some(high_score) = room.players.iter().map(|player| player.score).max() else {
        return;
    };
    room.winner_ids = room
        .players
        .iter()
        .filter(|player| player.score == high_score)
        .map(|player| player.id.clone())
        .collect();
    room.winner_id = room.winner_ids.first().cloned();
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn validation_ignores_blanks_trims_and_rejects_duplicates() {
        let words = validate_words(
            vec!["  Sir   Alonne ".into(), " ".into(), "Aldia".into()],
            3,
        )
        .expect("lista válida");
        assert_eq!(words, vec!["Sir Alonne", "Aldia"]);

        assert!(validate_words(vec!["Aldia".into(), " áldia ".into()], 3).is_err());
        assert!(validate_words(vec!["x".into()], 3).is_err());
        assert!(validate_words(vec!["x".repeat(MAX_CUSTOM_WORD_LENGTH + 1)], 3).is_err());
    }

    #[test]
    fn shuffle_is_a_stable_permutation_not_the_insertion_order() {
        let original = vec!["A".into(), "B".into(), "C".into()];
        let shuffled = shuffled_once(&original);
        assert_ne!(shuffled, original);
        let mut sorted = shuffled.clone();
        sorted.sort();
        assert_eq!(sorted, original);
    }
}
