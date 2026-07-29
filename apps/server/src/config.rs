use std::{env, time::Duration};

/// Configuração global carregada uma única vez na inicialização.
///
/// Todos os valores possuem padrão razoável para desenvolvimento local, de modo
/// que o servidor sobe mesmo sem `.env`.
#[derive(Debug, Clone)]
pub struct Config {
    pub host: String,
    pub port: u16,
    pub frontend_origins: Vec<String>,
    pub ai: AiConfig,
    pub room_idle_timeout: Duration,
    pub player_reconnect_grace: Duration,
    pub game_decision_timeout: Duration,
    pub max_players_per_room: usize,
    pub max_chat_message_length: usize,
    pub max_theme_length: usize,
}

#[derive(Debug, Clone)]
pub struct AiConfig {
    pub provider: String,
    pub api_key: Option<String>,
    pub model: String,
    pub base_url: Option<String>,
    pub timeout: Duration,
    pub max_retries: u32,
    pub requests_per_minute: usize,
    pub max_concurrent_requests: usize,
}

impl Config {
    pub fn from_env() -> Self {
        let ai = AiConfig {
            provider: string_env("AI_PROVIDER", "mock").to_lowercase(),
            api_key: optional_env("AI_API_KEY"),
            model: string_env("AI_MODEL", ""),
            base_url: optional_env("AI_BASE_URL"),
            timeout: Duration::from_secs(number_env("AI_TIMEOUT_SECONDS", 20)),
            max_retries: number_env("AI_MAX_RETRIES", 2) as u32,
            requests_per_minute: number_env("AI_REQUESTS_PER_MINUTE", 20) as usize,
            max_concurrent_requests: number_env("AI_MAX_CONCURRENT_REQUESTS", 3) as usize,
        };

        Self {
            host: string_env("SERVER_HOST", "0.0.0.0"),
            port: number_env("SERVER_PORT", 8080) as u16,
            frontend_origins: list_env("FRONTEND_ORIGIN", "http://localhost:5173"),
            ai,
            room_idle_timeout: Duration::from_secs(
                number_env("ROOM_IDLE_TIMEOUT_MINUTES", 30) * 60,
            ),
            player_reconnect_grace: Duration::from_secs(number_env(
                "PLAYER_RECONNECT_GRACE_SECONDS",
                20,
            )),
            game_decision_timeout: Duration::from_secs(number_env(
                "GAME_DECISION_TIMEOUT_SECONDS",
                60,
            )),
            max_players_per_room: number_env("MAX_PLAYERS_PER_ROOM", 12) as usize,
            max_chat_message_length: number_env("MAX_CHAT_MESSAGE_LENGTH", 200) as usize,
            max_theme_length: number_env("MAX_THEME_LENGTH", 120) as usize,
        }
    }
}

fn optional_env(key: &str) -> Option<String> {
    match env::var(key) {
        Ok(value) if !value.trim().is_empty() => Some(value.trim().to_string()),
        _ => None,
    }
}

fn string_env(key: &str, fallback: &str) -> String {
    optional_env(key).unwrap_or_else(|| fallback.to_string())
}

fn number_env(key: &str, fallback: u64) -> u64 {
    optional_env(key)
        .and_then(|value| value.parse::<u64>().ok())
        .unwrap_or(fallback)
}

fn list_env(key: &str, fallback: &str) -> Vec<String> {
    string_env(key, fallback)
        .split(',')
        .map(|item| item.trim().to_string())
        .filter(|item| !item.is_empty())
        .collect()
}
