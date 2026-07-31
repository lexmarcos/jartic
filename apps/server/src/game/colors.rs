use rand::{seq::SliceRandom, Rng};

use crate::{
    game::{
        guesses::{is_close_guess, is_correct_guess, normalize_word},
        round::{next_drawer, WORD_CHOICE_SECONDS},
    },
    models::{
        events::ServerEvent,
        now_ms,
        room::{
            ActiveColorsRound, ActiveRound, ColorsGameState, DrawTool, GameColor, Room, RoomStatus,
            RoundPhase,
        },
    },
};

pub const COLOR_SELECTION_SECONDS: u64 = WORD_CHOICE_SECONDS;
pub const ROOM_THEME: &str = "Cores";

pub const ALL_COLORS: [GameColor; 11] = [
    GameColor::Red,
    GameColor::Orange,
    GameColor::Yellow,
    GameColor::Green,
    GameColor::Blue,
    GameColor::Purple,
    GameColor::Pink,
    GameColor::Brown,
    GameColor::Black,
    GameColor::White,
    GameColor::Gray,
];

pub fn label(color: GameColor) -> &'static str {
    match color {
        GameColor::Red => "Vermelho",
        GameColor::Orange => "Laranja",
        GameColor::Yellow => "Amarelo",
        GameColor::Green => "Verde",
        GameColor::Blue => "Azul",
        GameColor::Purple => "Roxo",
        GameColor::Pink => "Rosa",
        GameColor::Brown => "Marrom",
        GameColor::Black => "Preto",
        GameColor::White => "Branco",
        GameColor::Gray => "Cinza",
    }
}

pub fn palette(color: GameColor) -> [&'static str; 5] {
    match color {
        GameColor::Red => ["#FECACA", "#F87171", "#EF4444", "#B91C1C", "#7F1D1D"],
        GameColor::Orange => ["#FED7AA", "#FB923C", "#F97316", "#C2410C", "#7C2D12"],
        GameColor::Yellow => ["#FEF3A3", "#FDE047", "#EAB308", "#A16207", "#713F12"],
        GameColor::Green => ["#BBF7D0", "#4ADE80", "#22C55E", "#15803D", "#14532D"],
        GameColor::Blue => ["#BFDBFE", "#60A5FA", "#3B82F6", "#1D4ED8", "#172554"],
        GameColor::Purple => ["#E9D5FF", "#C084FC", "#A855F7", "#7E22CE", "#581C87"],
        GameColor::Pink => ["#FBCFE8", "#F472B6", "#EC4899", "#BE185D", "#831843"],
        GameColor::Brown => ["#E7C7A5", "#C68B59", "#9A5B31", "#6F3D23", "#422517"],
        GameColor::Black => ["#9CA3AF", "#6B7280", "#374151", "#1F2937", "#030712"],
        GameColor::White => ["#E2E8F0", "#CBD5E1", "#B6C2D1", "#94A3B8", "#64748B"],
        GameColor::Gray => ["#D1D5DB", "#9CA3AF", "#6B7280", "#4B5563", "#1F2937"],
    }
}

pub fn accepted_guesses(color: GameColor) -> &'static [&'static str] {
    match color {
        GameColor::Red => &["vermelho", "vermelha"],
        GameColor::Orange => &["laranja"],
        GameColor::Yellow => &["amarelo", "amarela"],
        GameColor::Green => &["verde"],
        GameColor::Blue => &["azul"],
        GameColor::Purple => &["roxo", "roxa", "púrpura", "violeta"],
        GameColor::Pink => &["rosa", "cor-de-rosa", "cor de rosa"],
        GameColor::Brown => &["marrom", "castanho", "castanha"],
        GameColor::Black => &["preto", "preta"],
        GameColor::White => &["branco", "branca"],
        GameColor::Gray => &["cinza", "gris", "cinzento", "cinzenta"],
    }
}

/// A matriz é aplicada de forma simétrica entre opções e entre alvo/paleta.
pub fn forbidden_pairing(first: GameColor, second: GameColor) -> bool {
    use GameColor::*;
    matches!(
        (first, second),
        (Red, Pink)
            | (Pink, Red)
            | (Red, Orange)
            | (Orange, Red)
            | (Orange, Yellow)
            | (Yellow, Orange)
            | (Orange, Brown)
            | (Brown, Orange)
            | (Blue, Purple)
            | (Purple, Blue)
            | (Purple, Pink)
            | (Pink, Purple)
            | (Black, Gray)
            | (Gray, Black)
            | (White, Gray)
            | (Gray, White)
    )
}

fn valid_triples(
    used: &std::collections::HashSet<(GameColor, GameColor)>,
) -> Vec<([GameColor; 2], GameColor)> {
    let mut choices = Vec::new();
    for (first_index, first) in ALL_COLORS.iter().copied().enumerate() {
        for second in ALL_COLORS.iter().copied().skip(first_index + 1) {
            if forbidden_pairing(first, second) {
                continue;
            }
            for allowed in ALL_COLORS {
                if allowed == first
                    || allowed == second
                    || forbidden_pairing(first, allowed)
                    || forbidden_pairing(second, allowed)
                    || used.contains(&(first, allowed))
                    || used.contains(&(second, allowed))
                {
                    continue;
                }
                choices.push(([first, second], allowed));
            }
        }
    }
    choices
}

fn draw_setup(state: &mut ColorsGameState) -> ([GameColor; 2], GameColor) {
    let mut candidates = valid_triples(&state.used_combinations);
    if candidates.is_empty() {
        // O catálogo é finito. Um novo ciclo só começa depois que não há mais
        // um par de opções inéditas compatível com a mesma paleta.
        state.used_combinations.clear();
        candidates = valid_triples(&state.used_combinations);
    }

    let mut setup = *candidates
        .choose(&mut rand::thread_rng())
        .expect("o catálogo de cores contém combinações válidas");
    setup.0.shuffle(&mut rand::thread_rng());
    setup
}

pub fn begin_round(room: &mut Room) -> bool {
    let turn_order = room.turn_order.clone();
    let mut cursor = room.turn_cursor;
    let drawer = next_drawer(&turn_order, &mut cursor, &room.players);
    room.turn_cursor = cursor;
    let Some(drawer_id) = drawer else {
        return false;
    };

    let colors_state = room
        .colors_game
        .get_or_insert_with(ColorsGameState::default);
    let (target_options, allowed_drawing_color) = draw_setup(colors_state);

    for player in room.players.iter_mut() {
        player.has_guessed = false;
        player.round_score = 0;
    }

    let now = now_ms();
    let selection_ends_at = now + COLOR_SELECTION_SECONDS * 1_000;
    room.round_number += 1;
    room.status = RoomStatus::Playing;
    room.phase_ends_at = None;
    room.round = Some(ActiveRound {
        id: uuid::Uuid::new_v4().to_string(),
        number: room.round_number,
        drawer_id: drawer_id.clone(),
        word: None,
        word_choices: [String::new(), String::new()],
        phase: RoundPhase::Choosing,
        choice_ends_at: Some(selection_ends_at),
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
        colors: Some(ActiveColorsRound {
            target_options,
            selected_target: None,
            allowed_drawing_color,
        }),
    });
    room.touch();

    let drawer_name = room.nickname_of(&drawer_id);
    let round = room.round.as_ref().expect("rodada Cores recém-criada");
    room.broadcast(ServerEvent::RoundStarted {
        round: round.public_view(drawer_name),
        players: room.public_players(),
        server_time: now,
    });
    room.send_to(
        &drawer_id,
        ServerEvent::RoundColorChoices {
            round_id: round.id.clone(),
            choices: target_options,
            selection_ends_at,
        },
    );
    true
}

pub fn choose_target_color(
    room: &mut Room,
    player_id: &str,
    round_id: &str,
    choice_index: usize,
) -> Result<(), (&'static str, &'static str)> {
    let now = now_ms();
    let round = room
        .round
        .as_ref()
        .ok_or(("invalid_round", "Esta rodada não está mais ativa."))?;
    if round.id != round_id || round.phase != RoundPhase::Choosing || round.colors.is_none() {
        return Err(("invalid_round", "Esta escolha não está mais disponível."));
    }
    if round.drawer_id != player_id {
        return Err(("not_drawer", "Só o desenhista pode escolher a cor."));
    }
    if round.choice_ends_at.is_some_and(|deadline| now >= deadline) {
        return Err(("choice_expired", "O tempo para escolher terminou."));
    }
    if choice_index > 1 {
        return Err(("invalid_choice", "Escolha uma das duas cores."));
    }

    confirm_selection(room, choice_index, false)
}

/// Escolhe uma das opções quando o relógio oficial expira.
///
/// Se o desenhista estiver desconectado, a tolerância já registrada na rodada
/// continua sendo a autoridade e a vez será pulada pela política compartilhada.
pub fn auto_select_target(room: &mut Room) -> bool {
    let Some(round) = room.round.as_ref() else {
        return false;
    };
    if round.phase != RoundPhase::Choosing || round.colors.is_none() {
        return false;
    }
    if !room
        .player(&round.drawer_id)
        .is_some_and(|player| player.connected)
    {
        return false;
    }
    let choice_index = rand::thread_rng().gen_range(0..2);
    confirm_selection(room, choice_index, true).is_ok()
}

fn confirm_selection(
    room: &mut Room,
    choice_index: usize,
    auto_selected: bool,
) -> Result<(), (&'static str, &'static str)> {
    let now = now_ms();
    let (drawer_id, target, allowed, round_id) = {
        let round = room
            .round
            .as_mut()
            .ok_or(("invalid_round", "Esta rodada não está mais ativa."))?;
        if round.phase != RoundPhase::Choosing {
            return Err(("choice_locked", "A cor desta rodada já foi escolhida."));
        }
        let colors = round
            .colors
            .as_mut()
            .ok_or(("invalid_round", "Esta não é uma rodada de Cores."))?;
        if colors.selected_target.is_some() {
            return Err(("choice_locked", "A cor desta rodada já foi escolhida."));
        }
        let Some(target) = colors.target_options.get(choice_index).copied() else {
            return Err(("invalid_choice", "Escolha uma das duas cores."));
        };

        colors.selected_target = Some(target);
        round.word = Some(label(target).to_string());
        round.phase = RoundPhase::Drawing;
        round.choice_ends_at = None;
        round.ends_at = Some(now + round.duration_seconds as u64 * 1_000);
        (
            round.drawer_id.clone(),
            target,
            colors.allowed_drawing_color,
            round.id.clone(),
        )
    };

    room.colors_game
        .get_or_insert_with(ColorsGameState::default)
        .used_combinations
        .insert((target, allowed));
    room.touch();

    let drawer_name = room.nickname_of(&drawer_id);
    let public_round = room
        .round
        .as_ref()
        .expect("rodada Cores ativa")
        .public_view(drawer_name);
    room.broadcast(ServerEvent::RoundStarted {
        round: public_round,
        players: room.public_players(),
        server_time: now,
    });
    room.send_to(
        &drawer_id,
        ServerEvent::RoundColorPalette {
            round_id,
            selected_target_color: target,
            allowed_drawing_color: allowed,
            palette: palette(allowed).map(str::to_string),
            auto_selected,
        },
    );
    Ok(())
}

pub fn selected_target(round: &ActiveRound) -> Option<GameColor> {
    round.colors.as_ref()?.selected_target
}

pub fn is_correct_color_guess(guess: &str, color: GameColor) -> bool {
    accepted_guesses(color)
        .iter()
        .any(|accepted| is_correct_guess(guess, accepted))
}

pub fn is_close_color_guess(guess: &str, color: GameColor) -> bool {
    accepted_guesses(color)
        .iter()
        .any(|accepted| is_close_guess(guess, accepted))
}

pub fn reveals_color(text: &str, color: GameColor) -> bool {
    let normalized_text = normalize_word(text);
    let compact_text: String = normalized_text
        .chars()
        .filter(|character| character.is_alphanumeric())
        .collect();

    accepted_guesses(color).iter().any(|accepted| {
        let normalized_answer = normalize_word(accepted);
        let compact_answer: String = normalized_answer
            .chars()
            .filter(|character| character.is_alphanumeric())
            .collect();
        !compact_answer.is_empty()
            && (normalized_text.contains(&normalized_answer)
                || compact_text.contains(&compact_answer))
    })
}

pub fn validate_drawing_color(
    round: &ActiveRound,
    color: &str,
    _tool: DrawTool,
) -> Result<String, (&'static str, &'static str)> {
    let colors = round.colors.as_ref().ok_or((
        "invalid_color_round",
        "A paleta desta rodada não está disponível.",
    ))?;
    if colors.selected_target.is_none() || round.phase != RoundPhase::Drawing {
        return Err(("drawing_not_started", "O desenho ainda não começou."));
    }

    palette(colors.allowed_drawing_color)
        .iter()
        .find(|shade| shade.eq_ignore_ascii_case(color))
        .map(|shade| (*shade).to_string())
        .ok_or((
            "draw_color_not_allowed",
            "Use somente os cinco tons liberados para esta rodada.",
        ))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::collections::HashSet;

    #[test]
    fn every_color_has_five_distinct_hex_shades() {
        for color in ALL_COLORS {
            let shades = palette(color);
            assert_eq!(shades.len(), 5);
            assert_eq!(shades.iter().copied().collect::<HashSet<_>>().len(), 5);
            assert!(shades.iter().all(|shade| {
                shade.len() == 7
                    && shade.starts_with('#')
                    && shade[1..]
                        .chars()
                        .all(|character| character.is_ascii_hexdigit())
            }));
        }
    }

    #[test]
    fn setup_uses_distinct_non_forbidden_colors() {
        let mut state = ColorsGameState::default();
        for _ in 0..100 {
            let (options, allowed) = draw_setup(&mut state);
            assert_ne!(options[0], options[1]);
            assert_ne!(allowed, options[0]);
            assert_ne!(allowed, options[1]);
            assert!(!forbidden_pairing(options[0], options[1]));
            assert!(!forbidden_pairing(options[0], allowed));
            assert!(!forbidden_pairing(options[1], allowed));
            state.used_combinations.insert((options[0], allowed));
            state.used_combinations.insert((options[1], allowed));
        }
    }

    #[test]
    fn guesses_are_normalized_and_use_only_explicit_synonyms() {
        assert!(is_correct_color_guess("  PÚRPURA ", GameColor::Purple));
        assert!(is_correct_color_guess("cor-de-rosa", GameColor::Pink));
        assert!(is_correct_color_guess("VERMELHA", GameColor::Red));
        assert!(!is_correct_color_guess("azulado", GameColor::Blue));
        assert!(!is_correct_color_guess("violeta", GameColor::Blue));
    }

    #[test]
    fn direct_and_spaced_revelations_are_detected() {
        assert!(reveals_color("a cor é vermelha", GameColor::Red));
        assert!(reveals_color("v e r m e l h o", GameColor::Red));
        assert!(reveals_color("VER-ME-LHO", GameColor::Red));
        assert!(!reveals_color("parece quente", GameColor::Red));
    }

    #[test]
    fn palette_validation_rejects_alpha_and_external_colors() {
        let round = ActiveRound {
            id: "r1".into(),
            number: 1,
            drawer_id: "p1".into(),
            word: Some("Roxo".into()),
            word_choices: [String::new(), String::new()],
            phase: RoundPhase::Drawing,
            choice_ends_at: None,
            ends_at: Some(1),
            duration_seconds: 60,
            strokes: Vec::new(),
            total_points: 0,
            correct: Vec::new(),
            revealed_indices: Vec::new(),
            hints_given: 0,
            max_hints: 0,
            drawer_points: 0,
            target_winner_id: None,
            drawer_grace_until: None,
            colors: Some(ActiveColorsRound {
                target_options: [GameColor::Purple, GameColor::Green],
                selected_target: Some(GameColor::Purple),
                allowed_drawing_color: GameColor::Blue,
            }),
        };

        assert_eq!(
            validate_drawing_color(&round, "#60a5fa", DrawTool::Pen),
            Ok("#60A5FA".into())
        );
        assert!(validate_drawing_color(&round, "#60A5FA80", DrawTool::Pen).is_err());
        assert!(validate_drawing_color(&round, "#FF0000", DrawTool::Pen).is_err());
    }
}
