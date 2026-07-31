use serde::{Deserialize, Serialize};
use serde_json::Value;

use super::{
    now_ms,
    player::{PlayerId, PublicPlayer},
    room::{
        ChatMessage, DrawTool, GameColor, GameMode, PlayerPreparationView, Point, PublicRound,
        RoomSettings, RoomStatus, RoundHit, ScoreEntry, Stroke, TopicVoteView, WordSubmissionView,
    },
};

// ---------------------------------------------------------------------------
// Eventos enviados pelo cliente
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Copy, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "camelCase")]
pub enum ContinueMode {
    SameTheme,
    NewTheme,
}

/// Alterações permitidas ao líder antes do início da partida.
#[derive(Debug, Clone, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SettingsPatch {
    pub game_mode: Option<GameMode>,
    pub max_words_per_player: Option<usize>,
    pub max_players: Option<usize>,
    pub score_target: Option<u32>,
    pub round_duration_seconds: Option<u32>,
    pub is_public: Option<bool>,
    pub allow_join_in_progress: Option<bool>,
}

#[derive(Debug, Deserialize)]
#[serde(tag = "type", rename_all_fields = "camelCase")]
pub enum ClientEvent {
    /// Anexa a conexão à sala e pede o estado oficial completo.
    #[serde(rename = "join_room")]
    JoinRoom,
    #[serde(rename = "leave_room")]
    LeaveRoom,
    #[serde(rename = "start_game")]
    StartGame,
    #[serde(rename = "submit_guess")]
    SubmitGuess { text: String },
    #[serde(rename = "choose_word")]
    ChooseWord {
        round_id: String,
        choice_index: usize,
    },
    #[serde(rename = "choose_target_color")]
    ChooseTargetColor {
        round_id: String,
        choice_index: usize,
    },
    #[serde(rename = "request_hint")]
    RequestHint { round_id: String },
    #[serde(rename = "submit_custom_words")]
    SubmitCustomWords { words: Vec<String> },
    #[serde(rename = "set_preparation_ready")]
    SetPreparationReady { words: Vec<String> },
    #[serde(rename = "submit_topic_vote")]
    SubmitTopicVote { round_id: String, report: bool },
    #[serde(rename = "chat_message")]
    ChatMessage { text: String },
    #[serde(rename = "draw.stroke")]
    DrawStroke {
        stroke_id: String,
        color: String,
        width: f32,
        tool: DrawTool,
        points: Vec<Point>,
    },
    #[serde(rename = "draw.clear")]
    ClearCanvas,
    #[serde(rename = "draw.undo")]
    UndoStroke { stroke_id: String },
    #[serde(rename = "kick_player")]
    KickPlayer { player_id: PlayerId },
    #[serde(rename = "update_settings")]
    UpdateSettings { settings: SettingsPatch },
    #[serde(rename = "continue_game")]
    ContinueGame {
        mode: ContinueMode,
        #[serde(default)]
        theme: Option<String>,
    },
    #[serde(rename = "finish_room")]
    FinishRoom,
    #[serde(rename = "ping")]
    Ping,
}

impl ClientEvent {
    /// Nome curto e seguro para log — nunca inclui conteúdo do usuário.
    pub fn kind(&self) -> &'static str {
        match self {
            ClientEvent::JoinRoom => "join_room",
            ClientEvent::LeaveRoom => "leave_room",
            ClientEvent::StartGame => "start_game",
            ClientEvent::SubmitGuess { .. } => "submit_guess",
            ClientEvent::ChooseWord { .. } => "choose_word",
            ClientEvent::ChooseTargetColor { .. } => "choose_target_color",
            ClientEvent::RequestHint { .. } => "request_hint",
            ClientEvent::SubmitCustomWords { .. } => "submit_custom_words",
            ClientEvent::SetPreparationReady { .. } => "set_preparation_ready",
            ClientEvent::SubmitTopicVote { .. } => "submit_topic_vote",
            ClientEvent::ChatMessage { .. } => "chat_message",
            ClientEvent::DrawStroke { .. } => "draw.stroke",
            ClientEvent::ClearCanvas => "draw.clear",
            ClientEvent::UndoStroke { .. } => "draw.undo",
            ClientEvent::KickPlayer { .. } => "kick_player",
            ClientEvent::UpdateSettings { .. } => "update_settings",
            ClientEvent::ContinueGame { .. } => "continue_game",
            ClientEvent::FinishRoom => "finish_room",
            ClientEvent::Ping => "ping",
        }
    }
}

// ---------------------------------------------------------------------------
// Eventos enviados pelo servidor
// ---------------------------------------------------------------------------

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SelfView {
    pub id: PlayerId,
    pub nickname: String,
    pub is_leader: bool,
    pub is_drawer: bool,
    pub has_guessed: bool,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PublicRoom {
    pub id: String,
    pub code: String,
    pub name: String,
    pub theme: String,
    pub status: RoomStatus,
    pub status_label: &'static str,
    pub leader_id: PlayerId,
    pub settings: RoomSettings,
    pub round_number: u32,
    pub winner_ids: Vec<PlayerId>,
}

/// Estado oficial completo. É a única fonte de verdade do frontend após
/// qualquer reconexão.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RoomSnapshot {
    pub room: PublicRoom,
    pub players: Vec<PublicPlayer>,
    pub you: SelfView,
    pub round: Option<PublicRound>,
    pub phase_ends_at: Option<u64>,
    pub server_time: u64,
    pub scoreboard: Vec<ScoreEntry>,
    pub chat: Vec<ChatMessage>,
    /// Traços da rodada em andamento, para quem reconecta no meio do desenho.
    pub strokes: Vec<Stroke>,
    pub generation_error: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub word_submission: Option<WordSubmissionView>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub topic_vote: Option<TopicVoteView>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum GuessOutcome {
    Correct,
    Close,
    Wrong,
    Blocked,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum RoundEndReason {
    TimeUp,
    Everyone,
    DrawerLeft,
    ScoreTarget,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum RoomClosedReason {
    LeaderFinished,
    DecisionTimeout,
    Empty,
    Idle,
}

#[derive(Debug, Clone, Serialize)]
#[serde(tag = "type", rename_all_fields = "camelCase")]
pub enum ServerEvent {
    #[serde(rename = "room.snapshot")]
    RoomSnapshot { snapshot: Box<RoomSnapshot> },
    #[serde(rename = "room.state_changed")]
    RoomStateChanged {
        status: RoomStatus,
        status_label: &'static str,
        phase_ends_at: Option<u64>,
        server_time: u64,
    },
    #[serde(rename = "room.settings_updated")]
    RoomSettingsUpdated { settings: RoomSettings },
    #[serde(rename = "player.joined")]
    PlayerJoined {
        player: PublicPlayer,
        players: Vec<PublicPlayer>,
    },
    #[serde(rename = "player.left")]
    PlayerLeft {
        player_id: PlayerId,
        players: Vec<PublicPlayer>,
    },
    #[serde(rename = "player.updated")]
    PlayerUpdated {
        player: PublicPlayer,
        players: Vec<PublicPlayer>,
    },
    #[serde(rename = "leader.changed")]
    LeaderChanged {
        leader_id: PlayerId,
        players: Vec<PublicPlayer>,
    },
    #[serde(rename = "game.started")]
    GameStarted { score_target: u32, server_time: u64 },
    #[serde(rename = "word_submission.started")]
    WordSubmissionStarted {
        submission: WordSubmissionView,
        server_time: u64,
    },
    #[serde(rename = "word_submission.updated")]
    WordSubmissionUpdated {
        players: Vec<PlayerPreparationView>,
        server_time: u64,
    },
    #[serde(rename = "round.started")]
    RoundStarted {
        round: PublicRound,
        players: Vec<PublicPlayer>,
        server_time: u64,
    },
    /// Enviado exclusivamente ao desenhista durante a fase de escolha.
    #[serde(rename = "round.word_choices")]
    RoundWordChoices {
        round_id: String,
        choices: [String; 2],
        choice_ends_at: u64,
    },
    /// Enviado exclusivamente ao desenhista do modo Cores.
    #[serde(rename = "round.color_choices")]
    RoundColorChoices {
        round_id: String,
        choices: [GameColor; 2],
        selection_ends_at: u64,
    },
    /// Enviado exclusivamente ao desenhista depois que a escolha foi fechada.
    #[serde(rename = "round.color_palette")]
    RoundColorPalette {
        round_id: String,
        selected_target_color: GameColor,
        allowed_drawing_color: GameColor,
        palette: [String; 5],
        auto_selected: bool,
    },
    /// Enviado exclusivamente ao desenhista.
    #[serde(rename = "round.secret_word")]
    SecretWord {
        round_id: String,
        word: String,
        max_hints: u32,
    },
    #[serde(rename = "round.hint")]
    RoundHint {
        round_id: String,
        hint_number: u32,
        revealed: String,
        #[serde(skip_serializing_if = "Option::is_none")]
        word_length: Option<usize>,
        #[serde(skip_serializing_if = "Option::is_none")]
        word_pattern: Option<String>,
        round_value: u32,
    },
    #[serde(rename = "round.skipped")]
    RoundSkipped {
        round_id: String,
        drawer_id: PlayerId,
        drawer_name: String,
        server_time: u64,
    },
    #[serde(rename = "draw.stroke")]
    DrawStrokeBroadcast {
        round_id: String,
        stroke_id: String,
        color: String,
        width: f32,
        tool: DrawTool,
        points: Vec<Point>,
    },
    #[serde(rename = "draw.clear")]
    DrawClear { round_id: String },
    #[serde(rename = "draw.undo")]
    DrawUndo { round_id: String, stroke_id: String },
    #[serde(rename = "chat.message")]
    Chat { message: ChatMessage },
    /// Resposta privada ao autor do palpite.
    #[serde(rename = "guess.result")]
    GuessResult {
        outcome: GuessOutcome,
        points: u32,
        text: String,
    },
    #[serde(rename = "score.updated")]
    ScoreUpdated {
        scoreboard: Vec<ScoreEntry>,
        players: Vec<PublicPlayer>,
    },
    #[serde(rename = "round.ended")]
    RoundEnded {
        round_id: String,
        reason: RoundEndReason,
        word: String,
        drawer_id: PlayerId,
        drawer_name: String,
        drawer_points: i32,
        hits: Vec<RoundHit>,
        scoreboard: Vec<ScoreEntry>,
        next_phase_ends_at: u64,
        server_time: u64,
        #[serde(skip_serializing_if = "Option::is_none")]
        target_color: Option<GameColor>,
        #[serde(skip_serializing_if = "Option::is_none")]
        allowed_drawing_color: Option<GameColor>,
    },
    #[serde(rename = "topic_vote.started")]
    TopicVoteStarted {
        vote: TopicVoteView,
        server_time: u64,
    },
    #[serde(rename = "topic_vote.updated")]
    TopicVoteUpdated {
        vote: TopicVoteView,
        server_time: u64,
    },
    #[serde(rename = "topic_vote.finished")]
    TopicVoteFinished {
        round_id: String,
        approved: bool,
        report_count: usize,
        required_reports: usize,
        server_time: u64,
    },
    #[serde(rename = "score.corrected")]
    ScoreCorrected {
        round_id: String,
        drawer_id: PlayerId,
        drawer_name: String,
        removed_points: i32,
        penalty_points: i32,
        resulting_score: i32,
        scoreboard: Vec<ScoreEntry>,
        players: Vec<PublicPlayer>,
    },
    #[serde(rename = "game.ended")]
    GameEnded {
        winner_id: PlayerId,
        winner_ids: Vec<PlayerId>,
        podium: Vec<ScoreEntry>,
        scoreboard: Vec<ScoreEntry>,
        decision_ends_at: u64,
        server_time: u64,
    },
    #[serde(rename = "room.closed")]
    RoomClosed {
        reason: RoomClosedReason,
        message: String,
    },
    #[serde(rename = "error")]
    Error { code: String, message: String },
    #[serde(rename = "pong")]
    Pong { server_time: u64 },
}

impl ServerEvent {
    pub fn error(code: &str, message: &str) -> Self {
        ServerEvent::Error {
            code: code.to_string(),
            message: message.to_string(),
        }
    }
}

/// Envelope comum a todos os eventos do servidor.
#[derive(Debug, Clone, Serialize)]
pub struct ServerEnvelope {
    #[serde(rename = "eventId")]
    pub event_id: String,
    pub timestamp: u64,
    #[serde(rename = "roomId", skip_serializing_if = "Option::is_none")]
    pub room_id: Option<String>,
    #[serde(flatten)]
    pub payload: ServerEvent,
}

impl ServerEnvelope {
    pub fn new(room_id: Option<String>, payload: ServerEvent) -> Self {
        Self {
            event_id: uuid::Uuid::new_v4().to_string(),
            timestamp: now_ms(),
            room_id,
            payload,
        }
    }

    pub fn to_json(&self) -> String {
        serde_json::to_string(self).unwrap_or_else(|_| {
            let fallback = Value::String("{\"type\":\"error\"}".to_string());
            fallback.to_string()
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_draw_stroke_event() {
        let raw = r##"{
            "type": "draw.stroke",
            "eventId": "abc",
            "strokeId": "s1",
            "color": "#ff0000",
            "width": 4,
            "tool": "rectangleFilled",
            "points": [{ "x": 0.1, "y": 0.2 }]
        }"##;
        let event: ClientEvent = serde_json::from_str(raw).expect("evento válido");
        match event {
            ClientEvent::DrawStroke {
                stroke_id,
                tool,
                points,
                ..
            } => {
                assert_eq!(stroke_id, "s1");
                assert_eq!(tool, DrawTool::RectangleFilled);
                assert_eq!(points.len(), 1);
            }
            _ => panic!("variante inesperada"),
        }
    }

    #[test]
    fn rejects_unknown_event_type() {
        let raw = r#"{ "type": "nao_existe" }"#;
        assert!(serde_json::from_str::<ClientEvent>(raw).is_err());
    }

    #[test]
    fn parses_continue_game_with_new_theme() {
        let raw = r#"{ "type": "continue_game", "mode": "newTheme", "theme": "Animais" }"#;
        let event: ClientEvent = serde_json::from_str(raw).expect("evento válido");
        match event {
            ClientEvent::ContinueGame { mode, theme } => {
                assert_eq!(mode, ContinueMode::NewTheme);
                assert_eq!(theme.as_deref(), Some("Animais"));
            }
            _ => panic!("variante inesperada"),
        }
    }

    #[test]
    fn parses_word_choice_and_hint_requests() {
        let choice: ClientEvent =
            serde_json::from_str(r#"{ "type": "choose_word", "roundId": "r1", "choiceIndex": 1 }"#)
                .expect("escolha válida");
        assert!(matches!(
            choice,
            ClientEvent::ChooseWord {
                round_id,
                choice_index: 1
            } if round_id == "r1"
        ));

        let hint: ClientEvent =
            serde_json::from_str(r#"{ "type": "request_hint", "roundId": "r1" }"#)
                .expect("dica válida");
        assert!(matches!(
            hint,
            ClientEvent::RequestHint { round_id } if round_id == "r1"
        ));
    }

    #[test]
    fn parses_target_color_choice() {
        let event: ClientEvent = serde_json::from_str(
            r#"{ "type": "choose_target_color", "roundId": "r1", "choiceIndex": 1 }"#,
        )
        .expect("escolha válida");
        assert!(matches!(
            event,
            ClientEvent::ChooseTargetColor {
                round_id,
                choice_index: 1
            } if round_id == "r1"
        ));
    }

    #[test]
    fn envelope_carries_metadata() {
        let envelope =
            ServerEnvelope::new(Some("room-1".into()), ServerEvent::Pong { server_time: 42 });
        let json: Value = serde_json::from_str(&envelope.to_json()).expect("json válido");
        assert_eq!(json["type"], "pong");
        assert_eq!(json["roomId"], "room-1");
        assert!(json["eventId"].is_string());
        assert!(json["timestamp"].is_number());
    }
}
