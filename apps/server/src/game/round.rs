use rand::seq::SliceRandom;

use crate::models::{
    player::{Player, PlayerId},
    room::ActiveRound,
};

/// Tempo entre a entrega da palavra ao desenhista e o início do cronômetro.
pub const PREP_SECONDS: u64 = 4;
/// Duração da tela de resultado entre rodadas.
pub const ROUND_RESULTS_SECONDS: u64 = 8;
/// Frações do tempo decorrido em que uma letra é revelada.
pub const HINT_REVEAL_FRACTIONS: [f64; 2] = [0.5, 0.75];

/// Quantidade oficial de rodadas de uma partida.
pub fn total_rounds(cycles: u32, player_count: usize) -> u32 {
    cycles.max(1) * player_count.max(1) as u32
}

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
        .chars()
        .enumerate()
        .filter(|(index, character)| {
            character.is_alphanumeric() && !round.revealed_indices.contains(index)
        })
        .map(|(index, _)| index)
        .collect()
}

/// Sorteia uma letra ainda oculta, preservando ao menos metade da palavra
/// escondida.
pub fn pick_reveal_index(round: &ActiveRound) -> Option<usize> {
    let letters = round.word.chars().filter(|c| c.is_alphanumeric()).count();
    let max_reveals = letters.saturating_sub(1) / 2;
    if round.revealed_indices.len() >= max_reveals {
        return None;
    }

    let candidates = revealable_indices(round);
    candidates.choose(&mut rand::thread_rng()).copied()
}

/// Quantas dicas já deveriam ter sido reveladas neste ponto da rodada.
pub fn expected_reveals(elapsed_ms: u64, duration_ms: u64) -> usize {
    if duration_ms == 0 {
        return 0;
    }
    let fraction = elapsed_ms as f64 / duration_ms as f64;
    HINT_REVEAL_FRACTIONS
        .iter()
        .filter(|threshold| fraction >= **threshold)
        .count()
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
    fn total_rounds_multiplies_cycles_by_players() {
        assert_eq!(total_rounds(2, 4), 8);
        assert_eq!(total_rounds(0, 3), 3);
        assert_eq!(total_rounds(3, 0), 3);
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
    fn reveals_follow_elapsed_fractions() {
        assert_eq!(expected_reveals(0, 90_000), 0);
        assert_eq!(expected_reveals(45_000, 90_000), 1);
        assert_eq!(expected_reveals(80_000, 90_000), 2);
        assert_eq!(expected_reveals(10, 0), 0);
    }
}
