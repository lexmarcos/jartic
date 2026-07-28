pub mod events;
pub mod player;
pub mod room;

use std::time::{SystemTime, UNIX_EPOCH};

/// Relógio oficial do servidor em milissegundos desde a época Unix.
///
/// Todos os prazos enviados ao frontend usam esta base, acompanhados de
/// `serverTime`, para que o navegador consiga corrigir o próprio desvio sem
/// nunca decidir quando uma fase termina.
pub fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|value| value.as_millis() as u64)
        .unwrap_or(0)
}
