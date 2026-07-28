pub mod cleanup;
pub mod manager;
pub mod state_machine;

use crate::{game::guesses::dedupe_key, rooms::state_machine::SideEffect, state::AppState};

/// Executa os efeitos colaterais devolvidos pela máquina de estados.
/// Nada aqui roda com o lock da sala em mãos.
pub fn apply_effects(state: &AppState, room_id: &str, effects: Vec<SideEffect>) {
    for effect in effects {
        match effect {
            SideEffect::RemoveRoom => {
                state.rooms.remove(room_id);
                tracing::info!(room_id = %room_id, "sala removida da memória");
            }
            SideEffect::GenerateWords {
                generation_id,
                theme,
                amount,
                language,
                previously_used,
            } => {
                let state = state.clone();
                let room_id = room_id.to_string();
                tokio::spawn(async move {
                    generate_words_task(
                        state,
                        room_id,
                        generation_id,
                        theme,
                        amount,
                        language,
                        previously_used,
                    )
                    .await;
                });
            }
        }
    }
}

async fn generate_words_task(
    state: AppState,
    room_id: String,
    generation_id: u64,
    theme: String,
    amount: usize,
    language: String,
    previously_used: Vec<String>,
) {
    // Se a sala sumir durante a chamada, o resultado é simplesmente descartado.
    let mut used_keys = match state.rooms.get(&room_id) {
        Some(shared) => shared.lock().used_words_normalized.clone(),
        None => return,
    };
    used_keys.extend(previously_used.iter().map(|word| dedupe_key(word)));

    tracing::info!(room_id = %room_id, amount, "solicitando palavras à IA");

    let result = state
        .words
        .generate(&theme, amount, &language, &previously_used, &used_keys)
        .await;

    let Some(shared) = state.rooms.get(&room_id) else {
        tracing::info!(room_id = %room_id, "sala encerrada antes da resposta da IA");
        return;
    };

    let effects = {
        let mut room = shared.lock();
        match result {
            Ok(generated) => {
                state_machine::apply_generated_words(
                    &mut room,
                    generation_id,
                    generated.words,
                    generated.warning,
                );
            }
            Err(error) => {
                tracing::warn!(room_id = %room_id, error = %error, "geração de palavras falhou");
                state_machine::fail_generation(&mut room, generation_id, error.user_message());
            }
        }
        Vec::new()
    };

    apply_effects(&state, &room_id, effects);
}
