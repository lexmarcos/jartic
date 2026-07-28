use rand::seq::SliceRandom;

use crate::models::{
    player::{Player, PlayerId},
    room::ActiveRound,
};

/// Tempo máximo para o desenhista escolher uma das duas opções.
pub const WORD_CHOICE_SECONDS: u64 = 10;
/// Duração da tela de resultado entre rodadas.
pub const ROUND_RESULTS_SECONDS: u64 = 8;
pub const INITIAL_WORD_STOCK: usize = 24;
pub const REFILL_WORD_THRESHOLD: usize = 8;

/// Próximo desenhista seguindo a ordem rotativa, pulando quem saiu ou está
/// desconectado. Devolve `None` quando ninguém está apto.
pub fn next_drawer(
    turn_order: &[PlayerId],
    cursor: &mut usize,
    players: &[Player],
) -> Option<PlayerId> {
    if turn_order.is_empty() {
        return None;
    }

    for _ in 0..turn_order.len() {
        let candidate = &turn_order[*cursor % turn_order.len()];
        *cursor = (*cursor + 1) % turn_order.len();

        if players
            .iter()
            .any(|player| &player.id == candidate && player.connected)
        {
            return Some(candidate.clone());
        }
    }

    None
}

/// Índices de caracteres que ainda podem ser revelados como dica.
fn revealable_indices(round: &ActiveRound) -> Vec<usize> {
    round
        .word
        .as_deref()
        .unwrap_or_default()
        .chars()
        .enumerate()
        .filter(|(index, character)| {
            character.is_alphanumeric() && !round.revealed_indices.contains(index)
        })
        .map(|(index, _)| index)
        .collect()
}

/// Sorteia uma letra ainda oculta.
pub fn pick_reveal_index(round: &ActiveRound) -> Option<usize> {
    let candidates = revealable_indices(round);
    candidates.choose(&mut rand::thread_rng()).copied()
}

pub fn first_letter_index(round: &ActiveRound) -> Option<usize> {
    round
        .word
        .as_deref()
        .unwrap_or_default()
        .chars()
        .enumerate()
        .find(|(_, character)| character.is_alphanumeric())
        .map(|(index, _)| index)
}

/// Regra oficial: a quantidade cresce com o tamanho da palavra, limitada a 9.
pub fn max_hints(word: &str) -> u32 {
    let letters = word
        .chars()
        .filter(|character| character.is_alphanumeric())
        .count();
    if letters == 0 {
        return 0;
    }
    (1 + (letters.saturating_sub(1) / 2)).min(9) as u32
}

#[cfg(test)]
mod tests {
    use super::*;

    fn make_player(nickname: &str, connected: bool) -> Player {
        let mut player = Player::new(nickname.to_string());
        player.connected = connected;
        player
    }

    #[test]
    fn drawer_rotates_through_all_players() {
        let players = vec![
            make_player("a", true),
            make_player("b", true),
            make_player("c", true),
        ];
        let order: Vec<PlayerId> = players.iter().map(|player| player.id.clone()).collect();
        let mut cursor = 0usize;

        let picked: Vec<PlayerId> = (0..4)
            .filter_map(|_| next_drawer(&order, &mut cursor, &players))
            .collect();

        assert_eq!(picked[0], order[0]);
        assert_eq!(picked[1], order[1]);
        assert_eq!(picked[2], order[2]);
        assert_eq!(picked[3], order[0]);
    }

    #[test]
    fn drawer_selection_skips_disconnected_players() {
        let players = vec![make_player("a", false), make_player("b", true)];
        let order: Vec<PlayerId> = players.iter().map(|player| player.id.clone()).collect();
        let mut cursor = 0usize;

        assert_eq!(
            next_drawer(&order, &mut cursor, &players),
            Some(order[1].clone())
        );
    }

    #[test]
    fn drawer_selection_returns_none_when_nobody_is_connected() {
        let players = vec![make_player("a", false)];
        let order: Vec<PlayerId> = players.iter().map(|player| player.id.clone()).collect();
        let mut cursor = 0usize;

        assert_eq!(next_drawer(&order, &mut cursor, &players), None);
    }

    #[test]
    fn hint_limit_depends_on_letter_count_and_never_exceeds_nine() {
        assert_eq!(max_hints("oi"), 1);
        assert_eq!(max_hints("gato"), 2);
        assert_eq!(max_hints("guarda-chuva"), 6);
        assert_eq!(max_hints(&"a".repeat(40)), 9);
    }
}
