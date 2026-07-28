use std::{
    collections::{HashSet, VecDeque},
    time::Instant,
};

use serde::{Deserialize, Serialize};

use super::player::{Player, PlayerId, PublicPlayer};

/// Estados possíveis de uma sala. `Finished` é terminal: a sala é removida da
/// memória logo após entrar nele.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum RoomStatus {
    Waiting,
    GeneratingWords,
    Playing,
    RoundResults,
    GameResults,
    Finished,
}

impl RoomStatus {
    /// Rótulo curto exibido na listagem pública.
    pub fn label(self) -> &'static str {
        match self {
            RoomStatus::Waiting => "Aguardando jogadores",
            RoomStatus::GeneratingWords => "Preparando os desenhos",
            RoomStatus::Playing => "Partida em andamento",
            RoomStatus::RoundResults => "Resultado da rodada",
            RoomStatus::GameResults => "Próxima partida em breve",
            RoomStatus::Finished => "Encerrada",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum RoundPhase {
    /// Janela curta em que a palavra já foi entregue ao desenhista mas o
    /// cronômetro ainda não começou.
    Preparing,
    Drawing,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RoomSettings {
    pub max_players: usize,
    pub cycles: u32,
    pub round_duration_seconds: u32,
    pub is_public: bool,
    pub allow_join_in_progress: bool,
    pub language: String,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum DrawTool {
    Pen,
    Eraser,
    Fill,
    Line,
    Rectangle,
    RectangleFilled,
    Circle,
    Triangle,
}

#[derive(Debug, Clone, Copy, PartialEq, Serialize, Deserialize)]
pub struct Point {
    pub x: f32,
    pub y: f32,
}

/// Um traço acumulado da rodada. Os pontos chegam em lotes e são anexados ao
/// traço de mesmo `stroke_id`.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Stroke {
    pub stroke_id: String,
    pub color: String,
    pub width: f32,
    pub tool: DrawTool,
    pub points: Vec<Point>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ChatKind {
    System,
    Player,
    Correct,
    Close,
    Join,
    Leave,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ChatMessage {
    pub id: String,
    pub kind: ChatKind,
    pub author_id: Option<PlayerId>,
    pub author_name: Option<String>,
    pub text: String,
}

/// Rodada em andamento. `word` nunca sai daqui a não ser em `round.secret_word`
/// (privado ao desenhista) e em `round.ended` (após o fim da rodada).
#[derive(Debug)]
pub struct ActiveRound {
    pub id: String,
    pub number: u32,
    pub drawer_id: PlayerId,
    pub word: String,
    pub phase: RoundPhase,
    pub prep_ends_at: u64,
    pub ends_at: u64,
    pub duration_seconds: u32,
    pub strokes: Vec<Stroke>,
    pub total_points: usize,
    /// Acertos na ordem em que aconteceram, com os pontos concedidos.
    pub correct: Vec<RoundHit>,
    pub revealed_indices: Vec<usize>,
    pub drawer_grace_until: Option<u64>,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RoundHit {
    pub player_id: PlayerId,
    pub nickname: String,
    pub points: u32,
    pub position: u32,
}

impl ActiveRound {
    /// Máscara mostrada a quem não está desenhando: letras viram `_`, espaços e
    /// hífens permanecem, e letras já reveladas aparecem.
    pub fn pattern(&self) -> String {
        self.word
            .chars()
            .enumerate()
            .map(|(index, character)| {
                if character.is_whitespace() {
                    ' '
                } else if character == '-' {
                    '-'
                } else if self.revealed_indices.contains(&index) {
                    character
                } else {
                    '_'
                }
            })
            .collect()
    }

    pub fn word_length(&self) -> usize {
        self.word.chars().filter(|c| !c.is_whitespace()).count()
    }

    pub fn public_view(&self, drawer_name: String) -> PublicRound {
        PublicRound {
            id: self.id.clone(),
            number: self.number,
            drawer_id: self.drawer_id.clone(),
            drawer_name,
            phase: self.phase,
            word_pattern: self.pattern(),
            word_length: self.word_length(),
            prep_ends_at: self.prep_ends_at,
            ends_at: self.ends_at,
            duration_seconds: self.duration_seconds,
            correct_count: self.correct.len(),
        }
    }
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PublicRound {
    pub id: String,
    pub number: u32,
    pub drawer_id: PlayerId,
    pub drawer_name: String,
    pub phase: RoundPhase,
    pub word_pattern: String,
    pub word_length: usize,
    pub prep_ends_at: u64,
    pub ends_at: u64,
    pub duration_seconds: u32,
    pub correct_count: usize,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ScoreEntry {
    pub player_id: PlayerId,
    pub nickname: String,
    pub score: u32,
    pub position: u32,
}

/// Estado completo de uma sala. Vive somente em memória.
#[derive(Debug)]
pub struct Room {
    pub id: String,
    pub code: String,
    pub name: String,
    pub theme: String,
    pub settings: RoomSettings,
    pub status: RoomStatus,
    pub leader_id: PlayerId,
    /// Ordem de entrada preservada — é a base da rotação de desenhistas e da
    /// sucessão de liderança.
    pub players: Vec<Player>,
    pub turn_order: Vec<PlayerId>,
    pub turn_cursor: usize,
    pub used_words: Vec<String>,
    pub used_words_normalized: HashSet<String>,
    pub word_queue: VecDeque<String>,
    pub round: Option<ActiveRound>,
    pub round_number: u32,
    pub total_rounds: u32,
    /// Prazo da fase atual quando ela não pertence a uma rodada
    /// (`RoundResults` e `GameResults`).
    pub phase_ends_at: Option<u64>,
    pub last_activity: Instant,
    /// Janela de decisão do líder ao fim da partida, copiada da configuração.
    pub decision_timeout_ms: u64,
    /// Incrementado a cada pedido de palavras; respostas de IA com id antigo
    /// são descartadas.
    pub generation_id: u64,
    pub generation_error: Option<String>,
    pub chat: VecDeque<ChatMessage>,
}

pub const CHAT_HISTORY_LIMIT: usize = 60;

impl Room {
    pub fn player(&self, id: &str) -> Option<&Player> {
        self.players.iter().find(|player| player.id == id)
    }

    pub fn player_mut(&mut self, id: &str) -> Option<&mut Player> {
        self.players.iter_mut().find(|player| player.id == id)
    }

    pub fn player_by_token(&self, token: &str) -> Option<&Player> {
        self.players
            .iter()
            .find(|player| player.session_token == token)
    }

    pub fn nickname_of(&self, id: &str) -> String {
        self.player(id)
            .map(|player| player.nickname.clone())
            .unwrap_or_else(|| "Jogador".to_string())
    }

    pub fn drawer_id(&self) -> Option<&PlayerId> {
        self.round.as_ref().map(|round| &round.drawer_id)
    }

    pub fn is_drawer(&self, player_id: &str) -> bool {
        self.drawer_id().map(|id| id == player_id).unwrap_or(false)
    }

    pub fn connected_count(&self) -> usize {
        self.players
            .iter()
            .filter(|player| player.connected)
            .count()
    }

    pub fn joinable(&self) -> bool {
        if self.status == RoomStatus::Finished {
            return false;
        }
        if self.players.len() >= self.settings.max_players {
            return false;
        }
        match self.status {
            RoomStatus::Waiting => true,
            _ => self.settings.allow_join_in_progress,
        }
    }

    pub fn public_players(&self) -> Vec<PublicPlayer> {
        let drawer = self.drawer_id().cloned();
        self.players
            .iter()
            .map(|player| {
                player.public_view(
                    player.id == self.leader_id,
                    drawer.as_deref() == Some(player.id.as_str()),
                )
            })
            .collect()
    }

    pub fn scoreboard(&self) -> Vec<ScoreEntry> {
        let mut entries: Vec<_> = self
            .players
            .iter()
            .map(|player| (player.id.clone(), player.nickname.clone(), player.score))
            .collect();
        entries.sort_by(|a, b| b.2.cmp(&a.2).then_with(|| a.1.cmp(&b.1)));
        entries
            .into_iter()
            .enumerate()
            .map(|(index, (player_id, nickname, score))| ScoreEntry {
                player_id,
                nickname,
                score,
                position: index as u32 + 1,
            })
            .collect()
    }

    pub fn push_chat(&mut self, message: ChatMessage) {
        if self.chat.len() >= CHAT_HISTORY_LIMIT {
            self.chat.pop_front();
        }
        self.chat.push_back(message);
    }

    pub fn touch(&mut self) {
        self.last_activity = Instant::now();
    }

    /// Jogadores que ainda podem pontuar na rodada atual.
    pub fn eligible_guessers(&self) -> usize {
        let drawer = self.drawer_id().cloned();
        self.players
            .iter()
            .filter(|player| {
                player.connected
                    && !player.has_guessed
                    && drawer.as_deref() != Some(player.id.as_str())
            })
            .count()
    }
}
