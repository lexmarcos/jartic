mod ai;
mod api;
mod config;
mod error;
mod game;
mod models;
mod rooms;
mod state;
mod websocket;

use std::net::SocketAddr;

use axum::{
    http::{HeaderValue, Method},
    routing::{get, post},
    Router,
};
use tower_http::{
    cors::{AllowOrigin, CorsLayer},
    trace::TraceLayer,
};
use tracing_subscriber::{layer::SubscriberExt, util::SubscriberInitExt, EnvFilter};

use crate::{config::Config, state::AppState};

#[tokio::main]
async fn main() {
    let _ = dotenvy::dotenv();

    tracing_subscriber::registry()
        .with(EnvFilter::try_from_default_env().unwrap_or_else(|_| "info".into()))
        .with(tracing_subscriber::fmt::layer())
        .init();

    let config = Config::from_env();
    let address: SocketAddr = format!("{}:{}", config.host, config.port)
        .parse()
        .expect("endereço de escuta inválido");

    let origins: Vec<HeaderValue> = config
        .frontend_origins
        .iter()
        .filter_map(|origin| origin.parse::<HeaderValue>().ok())
        .collect();

    let cors = CorsLayer::new()
        .allow_origin(AllowOrigin::list(origins))
        .allow_methods([Method::GET, Method::POST, Method::OPTIONS])
        .allow_headers(tower_http::cors::Any);

    let state = AppState::new(config);
    rooms::cleanup::spawn_ticker(state.clone());

    let app = Router::new()
        .route("/health", get(api::health::health))
        .route(
            "/api/rooms",
            get(api::rooms::list_rooms).post(api::rooms::create_room),
        )
        .route("/api/rooms/{roomId}", get(api::rooms::get_room))
        .route("/api/rooms/{roomId}/join", post(api::rooms::join_room))
        .route("/ws", get(websocket::handler::ws_handler))
        .layer(TraceLayer::new_for_http())
        .layer(cors)
        .with_state(state);

    let listener = tokio::net::TcpListener::bind(address)
        .await
        .expect("não foi possível ouvir na porta configurada");

    tracing::info!(%address, "servidor do Jartic no ar");

    axum::serve(listener, app)
        .await
        .expect("falha ao servir a aplicação");
}
