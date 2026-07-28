use std::time::Duration;

use crate::{
    rooms::{apply_effects, state_machine},
    state::AppState,
};

/// Frequência do relógio oficial. Um único ticker dirige todas as salas.
const TICK_INTERVAL: Duration = Duration::from_millis(250);

pub fn spawn_ticker(state: AppState) {
    tokio::spawn(async move {
        let mut interval = tokio::time::interval(TICK_INTERVAL);
        interval.set_missed_tick_behavior(tokio::time::MissedTickBehavior::Skip);

        loop {
            interval.tick().await;
            run_tick(&state);
        }
    });
}

/// Percorre as salas aplicando prazos, tolerâncias de reconexão e limpeza.
fn run_tick(state: &AppState) {
    for (room_id, shared) in state.rooms.all() {
        let effects = {
            let mut room = shared.lock();
            state_machine::tick(&mut room, &state.config)
        };

        if !effects.is_empty() {
            apply_effects(state, &room_id, effects);
        }
    }
}
