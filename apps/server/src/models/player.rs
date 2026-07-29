use std::time::{Duration, Instant};

use serde::Serialize;
use tokio::sync::mpsc::UnboundedSender;

pub type PlayerId = String;

/// Canal de saída de uma conexão WebSocket. Guardamos apenas o texto já
/// serializado; a task da conexão apenas envolve em `Message::Text`.
pub type PlayerSink = UnboundedSender<String>;

/// Janela deslizante simples usada para limitar chat, palpites e desenho.
#[derive(Debug, Clone)]
pub struct RateWindow {
    started_at: Instant,
    count: u32,
}

impl Default for RateWindow {
    fn default() -> Self {
        Self {
            started_at: Instant::now(),
            count: 0,
        }
    }
}

impl RateWindow {
    /// Retorna `true` quando o evento cabe no orçamento da janela atual.
    pub fn allow(&mut self, limit: u32, window: Duration) -> bool {
        let now = Instant::now();
        if now.duration_since(self.started_at) >= window {
            self.started_at = now;
            self.count = 0;
        }
        if self.count >= limit {
            return false;
        }
        self.count += 1;
        true
    }
}

#[derive(Debug)]
pub struct Player {
    pub id: PlayerId,
    pub nickname: String,
    /// Segredo de reconexão. Nunca é enviado a outro jogador nem registrado
    /// integralmente em log.
    pub session_token: String,
    pub score: u32,
    /// Pontuação obtida na rodada atual, usada apenas na tela de resultados.
    pub round_score: u32,
    pub connected: bool,
    pub joined_at: Instant,
    pub disconnected_at: Option<Instant>,
    pub has_guessed: bool,
    /// Marca se a entrada do jogador já foi anunciada na sala.
    pub announced: bool,
    /// Numera as conexões deste jogador. Com o token em `localStorage` duas
    /// abas podem abrir a mesma sessão; só a conexão mais recente vale, e uma
    /// aba antiga morrendo não pode declarar a queda da atual.
    pub connection_epoch: u64,
    pub sink: Option<PlayerSink>,
    pub chat_window: RateWindow,
    pub draw_window: RateWindow,
}

impl Player {
    pub fn new(nickname: String) -> Self {
        Self {
            id: uuid::Uuid::new_v4().to_string(),
            nickname,
            session_token: uuid::Uuid::new_v4().to_string(),
            score: 0,
            round_score: 0,
            connected: false,
            joined_at: Instant::now(),
            disconnected_at: Some(Instant::now()),
            has_guessed: false,
            announced: false,
            connection_epoch: 0,
            sink: None,
            chat_window: RateWindow::default(),
            draw_window: RateWindow::default(),
        }
    }

    pub fn public_view(&self, is_leader: bool, is_drawing: bool) -> PublicPlayer {
        PublicPlayer {
            id: self.id.clone(),
            nickname: self.nickname.clone(),
            score: self.score,
            round_score: self.round_score,
            connected: self.connected,
            is_leader,
            is_drawing,
            has_guessed: self.has_guessed,
        }
    }
}

/// Projeção pública de um jogador. Não contém token de sessão.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PublicPlayer {
    pub id: PlayerId,
    pub nickname: String,
    pub score: u32,
    pub round_score: u32,
    pub connected: bool,
    pub is_leader: bool,
    pub is_drawing: bool,
    pub has_guessed: bool,
}

/// Remove caracteres de controle, colapsa espaços e limita o tamanho.
pub fn sanitize_nickname(raw: &str) -> Option<String> {
    let cleaned: String = raw
        .chars()
        .filter(|c| !c.is_control())
        .collect::<String>()
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ");

    let cleaned = cleaned.trim();
    if cleaned.is_empty() {
        return None;
    }

    let truncated: String = cleaned.chars().take(18).collect();
    Some(truncated)
}

/// Garante apelidos únicos dentro da sala acrescentando um sufixo numérico.
pub fn unique_nickname(desired: &str, taken: &[String]) -> String {
    if !taken.iter().any(|name| name.eq_ignore_ascii_case(desired)) {
        return desired.to_string();
    }
    for suffix in 2..=99 {
        let candidate = format!("{desired} ({suffix})");
        if !taken
            .iter()
            .any(|name| name.eq_ignore_ascii_case(&candidate))
        {
            return candidate;
        }
    }
    format!("{desired} ({})", uuid::Uuid::new_v4().simple())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitizes_and_truncates_nicknames() {
        assert_eq!(
            sanitize_nickname("  Marco\u{7}suel  "),
            Some("Marcosuel".into())
        );
        assert_eq!(sanitize_nickname("a   b"), Some("a b".into()));
        assert_eq!(sanitize_nickname("   "), None);
        assert_eq!(
            sanitize_nickname("abcdefghijklmnopqrstuvwxyz").map(|n| n.chars().count()),
            Some(18)
        );
    }

    #[test]
    fn deduplicates_nicknames() {
        let taken = vec!["Jhow".to_string()];
        assert_eq!(unique_nickname("Jhow", &taken), "Jhow (2)");
        assert_eq!(unique_nickname("Outro", &taken), "Outro");
    }

    #[test]
    fn rate_window_blocks_after_limit() {
        let mut window = RateWindow::default();
        let span = Duration::from_secs(5);
        assert!(window.allow(2, span));
        assert!(window.allow(2, span));
        assert!(!window.allow(2, span));
    }
}
