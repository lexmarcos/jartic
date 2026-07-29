use std::sync::Arc;

use crate::{
    ai::word_generator::{build_generator, WordService},
    config::Config,
    rooms::manager::RoomManager,
};

/// Estado compartilhado da aplicação. Tudo vive em memória.
#[derive(Clone)]
pub struct AppState {
    pub config: Arc<Config>,
    pub rooms: Arc<RoomManager>,
    pub words: Arc<WordService>,
}

impl AppState {
    pub fn new(config: Config) -> Self {
        let config = Arc::new(config);
        let generator = build_generator(&config.ai);

        tracing::info!(provider = generator.name(), "provedor de palavras ativo");

        let words = Arc::new(WordService::with_limits(
            generator,
            config.ai.timeout,
            config.ai.max_retries,
            config.ai.requests_per_minute,
            config.ai.max_concurrent_requests,
        ));

        Self {
            rooms: Arc::new(RoomManager::new(config.clone())),
            words,
            config,
        }
    }
}
