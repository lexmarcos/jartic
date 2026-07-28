/// Contexto da pontuação de um acerto. A rodada começa valendo 10 e perde um
/// ponto por dica, nunca ficando abaixo de 1.
#[derive(Debug, Clone, Copy)]
pub struct GuesserScoreContext {
    /// Posição do acerto na rodada, começando em 1.
    pub position: u32,
    pub round_value: u32,
}

/// Pontos creditados ao desenhista no mesmo acerto.
#[derive(Debug, Clone, Copy)]
pub struct DrawerScoreContext {
    pub position: u32,
    pub round_value: u32,
}

pub trait ScoringStrategy: Send + Sync {
    fn calculate_guesser_score(&self, context: GuesserScoreContext) -> u32;
    fn calculate_drawer_score(&self, context: DrawerScoreContext) -> u32;
}

#[derive(Debug, Default, Clone, Copy)]
pub struct DefaultScoring;

impl ScoringStrategy for DefaultScoring {
    fn calculate_guesser_score(&self, context: GuesserScoreContext) -> u32 {
        context
            .round_value
            .max(1)
            .saturating_sub(context.position.saturating_sub(1))
            .max(1)
    }

    fn calculate_drawer_score(&self, context: DrawerScoreContext) -> u32 {
        if context.position == 1 {
            context.round_value.max(1) + 1
        } else {
            2
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn guessers_score_by_position_with_a_floor_of_one() {
        let scoring = DefaultScoring;
        assert_eq!(
            scoring.calculate_guesser_score(GuesserScoreContext {
                position: 1,
                round_value: 10,
            }),
            10
        );
        assert_eq!(
            scoring.calculate_guesser_score(GuesserScoreContext {
                position: 2,
                round_value: 10,
            }),
            9
        );
        assert_eq!(
            scoring.calculate_guesser_score(GuesserScoreContext {
                position: 20,
                round_value: 3,
            }),
            1
        );
    }

    #[test]
    fn hints_reduce_the_round_value() {
        let scoring = DefaultScoring;
        assert_eq!(
            scoring.calculate_guesser_score(GuesserScoreContext {
                position: 1,
                round_value: 7,
            }),
            7
        );
    }

    #[test]
    fn drawer_gets_value_plus_one_then_two_per_additional_hit() {
        let scoring = DefaultScoring;
        assert_eq!(
            scoring.calculate_drawer_score(DrawerScoreContext {
                position: 1,
                round_value: 8,
            }),
            9
        );
        assert_eq!(
            scoring.calculate_drawer_score(DrawerScoreContext {
                position: 2,
                round_value: 8,
            }),
            2
        );
    }
}
