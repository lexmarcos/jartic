/// Contexto de pontuação de quem acertou o desenho.
///
/// `position` e `total_guessers` não entram na regra padrão, mas fazem parte do
/// contrato de `ScoringStrategy` para estratégias futuras (bônus por ordem de
/// acerto, por exemplo).
#[allow(dead_code)]
#[derive(Debug, Clone, Copy)]
pub struct GuesserScoreContext {
    pub remaining_ms: u64,
    pub round_duration_seconds: u32,
    /// Posição do acerto na rodada, começando em 1.
    pub position: u32,
    pub total_guessers: usize,
}

/// Contexto de pontuação do desenhista.
#[allow(dead_code)]
#[derive(Debug, Clone, Copy)]
pub struct DrawerScoreContext {
    pub correct_count: usize,
    pub total_guessers: usize,
    pub round_duration_seconds: u32,
}

/// Estratégia de pontuação plugável.
///
/// Toda regra de pontos vive atrás desta interface, então trocar o balanceamento
/// no futuro não exige mexer no fluxo da partida.
pub trait ScoringStrategy: Send + Sync {
    fn calculate_guesser_score(&self, context: GuesserScoreContext) -> u32;
    fn calculate_drawer_score(&self, context: DrawerScoreContext) -> u32;
}

/// Regra inicial: pontos proporcionais ao tempo restante, com piso de 100.
#[derive(Debug, Default, Clone, Copy)]
pub struct DefaultScoring;

pub const MIN_GUESSER_SCORE: u32 = 100;
pub const MAX_GUESSER_SCORE: u32 = 1000;
pub const DRAWER_POINTS_PER_HIT: u32 = 100;

impl ScoringStrategy for DefaultScoring {
    fn calculate_guesser_score(&self, context: GuesserScoreContext) -> u32 {
        let duration_ms = (context.round_duration_seconds.max(1) as f64) * 1000.0;
        let ratio = (context.remaining_ms as f64 / duration_ms).clamp(0.0, 1.0);
        let raw = (MAX_GUESSER_SCORE as f64 * ratio).round() as u32;
        raw.clamp(MIN_GUESSER_SCORE, MAX_GUESSER_SCORE)
    }

    fn calculate_drawer_score(&self, context: DrawerScoreContext) -> u32 {
        DRAWER_POINTS_PER_HIT * context.correct_count as u32
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn guesser(remaining_ms: u64) -> GuesserScoreContext {
        GuesserScoreContext {
            remaining_ms,
            round_duration_seconds: 90,
            position: 1,
            total_guessers: 4,
        }
    }

    #[test]
    fn faster_guesses_score_more() {
        let strategy = DefaultScoring;
        let fast = strategy.calculate_guesser_score(guesser(90_000));
        let medium = strategy.calculate_guesser_score(guesser(45_000));
        assert_eq!(fast, 1000);
        assert_eq!(medium, 500);
        assert!(fast > medium);
    }

    #[test]
    fn guesser_score_has_a_floor_and_a_ceiling() {
        let strategy = DefaultScoring;
        assert_eq!(strategy.calculate_guesser_score(guesser(0)), 100);
        assert_eq!(strategy.calculate_guesser_score(guesser(1)), 100);
        assert_eq!(strategy.calculate_guesser_score(guesser(999_999)), 1000);
    }

    #[test]
    fn drawer_score_follows_number_of_hits() {
        let strategy = DefaultScoring;
        let score = strategy.calculate_drawer_score(DrawerScoreContext {
            correct_count: 3,
            total_guessers: 5,
            round_duration_seconds: 90,
        });
        assert_eq!(score, 300);

        let empty = strategy.calculate_drawer_score(DrawerScoreContext {
            correct_count: 0,
            total_guessers: 5,
            round_duration_seconds: 90,
        });
        assert_eq!(empty, 0);
    }

    #[test]
    fn zero_duration_does_not_panic() {
        let strategy = DefaultScoring;
        let score = strategy.calculate_guesser_score(GuesserScoreContext {
            remaining_ms: 10,
            round_duration_seconds: 0,
            position: 1,
            total_guessers: 1,
        });
        assert!(score >= MIN_GUESSER_SCORE);
    }
}
