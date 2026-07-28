use axum::{
    http::StatusCode,
    response::{IntoResponse, Response},
    Json,
};
use serde::Serialize;
use thiserror::Error;

/// Erros retornados pela camada HTTP.
///
/// Nenhuma variante carrega a palavra secreta ou tokens de sessão: as mensagens
/// são sempre voltadas ao usuário final.
#[derive(Debug, Error)]
pub enum ApiError {
    #[error("Sala não encontrada.")]
    RoomNotFound,
    #[error("Esta sala está cheia.")]
    RoomFull,
    #[error("Esta sala não aceita novos jogadores agora.")]
    RoomClosedForJoin,
    #[error("{0}")]
    Validation(String),
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ErrorBody {
    error: ErrorPayload,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
struct ErrorPayload {
    code: &'static str,
    message: String,
}

impl ApiError {
    fn parts(&self) -> (StatusCode, &'static str) {
        match self {
            ApiError::RoomNotFound => (StatusCode::NOT_FOUND, "room_not_found"),
            ApiError::RoomFull => (StatusCode::CONFLICT, "room_full"),
            ApiError::RoomClosedForJoin => (StatusCode::CONFLICT, "room_closed_for_join"),
            ApiError::Validation(_) => (StatusCode::BAD_REQUEST, "validation_error"),
        }
    }
}

impl IntoResponse for ApiError {
    fn into_response(self) -> Response {
        let (status, code) = self.parts();
        let body = ErrorBody {
            error: ErrorPayload {
                code,
                message: self.to_string(),
            },
        };
        (status, Json(body)).into_response()
    }
}

pub type ApiResult<T> = Result<T, ApiError>;
