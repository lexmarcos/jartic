use std::{collections::HashSet, sync::Arc, time::Duration};

use async_trait::async_trait;
use rand::seq::SliceRandom;
use serde::Deserialize;
use serde_json::json;

use crate::{
    ai::{
        provider::{
            build_system_prompt, build_user_prompt, extract_json_object, GenerateWordsRequest,
            WordGenerationError, WordGenerator,
        },
        validation::{fallback_words, sanitize_candidates, FALLBACK_WORDS},
    },
    config::AiConfig,
    game::guesses::dedupe_key,
};

/// Formato estruturado exigido do provedor.
#[derive(Debug, Deserialize)]
struct WordsPayload {
    #[serde(default)]
    words: Vec<String>,
}

fn parse_words(raw: &str) -> Result<Vec<String>, WordGenerationError> {
    let json = extract_json_object(raw)
        .ok_or_else(|| WordGenerationError::InvalidResponse("sem JSON na resposta".into()))?;

    let payload: WordsPayload = serde_json::from_str(json)
        .map_err(|error| WordGenerationError::InvalidResponse(error.to_string()))?;

    if payload.words.is_empty() {
        return Err(WordGenerationError::InvalidResponse("lista vazia".into()));
    }

    Ok(payload.words)
}

fn map_status(status: reqwest::StatusCode, body: &str) -> WordGenerationError {
    match status.as_u16() {
        401 | 403 => WordGenerationError::Unauthorized,
        429 => WordGenerationError::RateLimited,
        _ => WordGenerationError::Provider(format!(
            "status {} — {}",
            status,
            body.chars().take(200).collect::<String>()
        )),
    }
}

// ---------------------------------------------------------------------------
// Provedor compatível com a API de chat da OpenAI
// ---------------------------------------------------------------------------

pub struct OpenAiWordGenerator {
    client: reqwest::Client,
    api_key: String,
    model: String,
    base_url: String,
}

impl OpenAiWordGenerator {
    pub fn new(client: reqwest::Client, config: &AiConfig) -> Self {
        Self {
            client,
            api_key: config.api_key.clone().unwrap_or_default(),
            model: if config.model.is_empty() {
                "gpt-4o-mini".to_string()
            } else {
                config.model.clone()
            },
            base_url: config
                .base_url
                .clone()
                .unwrap_or_else(|| "https://api.openai.com/v1".to_string()),
        }
    }
}

#[async_trait]
impl WordGenerator for OpenAiWordGenerator {
    fn name(&self) -> &'static str {
        "openai"
    }

    async fn generate_words(
        &self,
        request: GenerateWordsRequest,
    ) -> Result<Vec<String>, WordGenerationError> {
        if self.api_key.is_empty() {
            return Err(WordGenerationError::Unauthorized);
        }

        let body = json!({
            "model": self.model,
            "response_format": { "type": "json_object" },
            "messages": [
                { "role": "system", "content": build_system_prompt(&request.language) },
                { "role": "user", "content": build_user_prompt(&request) }
            ]
        });

        let response = self
            .client
            .post(format!(
                "{}/chat/completions",
                self.base_url.trim_end_matches('/')
            ))
            .bearer_auth(&self.api_key)
            .json(&body)
            .send()
            .await
            .map_err(|error| WordGenerationError::Transport(error.to_string()))?;

        let status = response.status();
        let text = response
            .text()
            .await
            .map_err(|error| WordGenerationError::Transport(error.to_string()))?;

        if !status.is_success() {
            return Err(map_status(status, &text));
        }

        let parsed: serde_json::Value = serde_json::from_str(&text)
            .map_err(|error| WordGenerationError::InvalidResponse(error.to_string()))?;

        let content = parsed["choices"][0]["message"]["content"]
            .as_str()
            .ok_or_else(|| WordGenerationError::InvalidResponse("conteúdo ausente".into()))?;

        parse_words(content)
    }
}

// ---------------------------------------------------------------------------
// Provedor Anthropic (Messages API)
// ---------------------------------------------------------------------------

pub struct AnthropicWordGenerator {
    client: reqwest::Client,
    api_key: String,
    model: String,
    base_url: String,
}

impl AnthropicWordGenerator {
    pub fn new(client: reqwest::Client, config: &AiConfig) -> Self {
        Self {
            client,
            api_key: config.api_key.clone().unwrap_or_default(),
            model: if config.model.is_empty() {
                "claude-opus-5".to_string()
            } else {
                config.model.clone()
            },
            base_url: config
                .base_url
                .clone()
                .unwrap_or_else(|| "https://api.anthropic.com/v1".to_string()),
        }
    }
}

#[async_trait]
impl WordGenerator for AnthropicWordGenerator {
    fn name(&self) -> &'static str {
        "anthropic"
    }

    async fn generate_words(
        &self,
        request: GenerateWordsRequest,
    ) -> Result<Vec<String>, WordGenerationError> {
        if self.api_key.is_empty() {
            return Err(WordGenerationError::Unauthorized);
        }

        // Os modelos atuais rejeitam parâmetros de sampling (`temperature`,
        // `top_p`, `top_k`) com HTTP 400, portanto o corpo é mínimo.
        let body = json!({
            "model": self.model,
            "max_tokens": 1024,
            "system": build_system_prompt(&request.language),
            "messages": [
                { "role": "user", "content": build_user_prompt(&request) }
            ]
        });

        let response = self
            .client
            .post(format!("{}/messages", self.base_url.trim_end_matches('/')))
            .header("x-api-key", &self.api_key)
            .header("anthropic-version", "2023-06-01")
            .json(&body)
            .send()
            .await
            .map_err(|error| WordGenerationError::Transport(error.to_string()))?;

        let status = response.status();
        let text = response
            .text()
            .await
            .map_err(|error| WordGenerationError::Transport(error.to_string()))?;

        if !status.is_success() {
            return Err(map_status(status, &text));
        }

        let parsed: serde_json::Value = serde_json::from_str(&text)
            .map_err(|error| WordGenerationError::InvalidResponse(error.to_string()))?;

        if parsed["stop_reason"].as_str() == Some("refusal") {
            return Err(WordGenerationError::Provider("recusa do provedor".into()));
        }

        let content = parsed["content"]
            .as_array()
            .and_then(|blocks| {
                blocks
                    .iter()
                    .find(|block| block["type"] == "text")
                    .and_then(|block| block["text"].as_str())
            })
            .ok_or_else(|| WordGenerationError::InvalidResponse("conteúdo ausente".into()))?;

        parse_words(content)
    }
}

// ---------------------------------------------------------------------------
// Provedor local para desenvolvimento e testes
// ---------------------------------------------------------------------------

/// Gerador determinístico o suficiente para desenvolver sem chave de IA.
/// Nunca é usado quando um provedor real está configurado.
pub struct MockWordGenerator;

#[async_trait]
impl WordGenerator for MockWordGenerator {
    fn name(&self) -> &'static str {
        "mock"
    }

    async fn generate_words(
        &self,
        request: GenerateWordsRequest,
    ) -> Result<Vec<String>, WordGenerationError> {
        let mut pool: Vec<String> = FALLBACK_WORDS.iter().map(|word| word.to_string()).collect();
        pool.shuffle(&mut rand::thread_rng());

        let used: HashSet<String> = request
            .previously_used_words
            .iter()
            .map(|word| dedupe_key(word))
            .collect();

        let mut words = sanitize_candidates(pool, &used, request.amount);

        // Garante que continuar a sala sempre produza itens inéditos, mesmo
        // depois de esgotar a lista base.
        let mut suffix = 2;
        while words.len() < request.amount && suffix < 40 {
            let extras: Vec<String> = FALLBACK_WORDS
                .iter()
                .map(|word| format!("{word} {suffix}"))
                .collect();
            let mut merged: HashSet<String> = used.clone();
            merged.extend(words.iter().map(|word| dedupe_key(word)));
            words.extend(sanitize_candidates(
                extras,
                &merged,
                request.amount - words.len(),
            ));
            suffix += 1;
        }

        Ok(words)
    }
}

// ---------------------------------------------------------------------------
// Orquestração: timeout, retry, validação e fallback
// ---------------------------------------------------------------------------

pub struct WordService {
    generator: Arc<dyn WordGenerator>,
    timeout: Duration,
    max_retries: u32,
}

pub struct GeneratedWords {
    pub words: Vec<String>,
    /// Preenchido quando a lista veio do fallback local.
    pub warning: Option<String>,
}

impl WordService {
    pub fn new(generator: Arc<dyn WordGenerator>, timeout: Duration, max_retries: u32) -> Self {
        Self {
            generator,
            timeout,
            max_retries,
        }
    }

    pub fn provider_name(&self) -> &'static str {
        self.generator.name()
    }

    /// Pede palavras ao provedor, valida a resposta e recorre à lista local
    /// quando todas as tentativas falham.
    pub async fn generate(
        &self,
        theme: &str,
        amount: usize,
        language: &str,
        previously_used: &[String],
        used_keys: &HashSet<String>,
    ) -> Result<GeneratedWords, WordGenerationError> {
        let mut last_error: Option<WordGenerationError> = None;

        for attempt in 0..=self.max_retries {
            let request = GenerateWordsRequest {
                theme: theme.to_string(),
                amount: amount + 3,
                previously_used_words: previously_used.to_vec(),
                language: language.to_string(),
            };

            let outcome =
                tokio::time::timeout(self.timeout, self.generator.generate_words(request)).await;

            match outcome {
                Err(_) => {
                    tracing::warn!(attempt, provider = self.generator.name(), "timeout da IA");
                    last_error = Some(WordGenerationError::Timeout);
                }
                Ok(Err(error)) => {
                    tracing::warn!(
                        attempt,
                        provider = self.generator.name(),
                        error = %error,
                        "falha na geração de palavras"
                    );
                    let retryable = error.is_retryable();
                    last_error = Some(error);
                    if !retryable {
                        break;
                    }
                }
                Ok(Ok(candidates)) => {
                    let words = sanitize_candidates(candidates, used_keys, amount);
                    if words.len() >= amount {
                        return Ok(GeneratedWords {
                            words,
                            warning: None,
                        });
                    }
                    tracing::warn!(
                        attempt,
                        obtained = words.len(),
                        needed = amount,
                        "palavras insuficientes após validação"
                    );
                    last_error = Some(WordGenerationError::InvalidResponse(
                        "quantidade insuficiente".into(),
                    ));
                }
            }
        }

        let fallback = fallback_words(used_keys, amount);
        if fallback.len() >= amount {
            tracing::warn!("usando lista de palavras de reserva");
            return Ok(GeneratedWords {
                words: fallback,
                warning: Some(
                    "A IA não respondeu a tempo. Jogando com uma lista genérica desta vez."
                        .to_string(),
                ),
            });
        }

        Err(last_error.unwrap_or(WordGenerationError::Timeout))
    }
}

/// Constrói o provedor a partir da configuração. Sem chave, cai no mock.
pub fn build_generator(config: &AiConfig) -> Arc<dyn WordGenerator> {
    let client = reqwest::Client::builder()
        .timeout(config.timeout + Duration::from_secs(5))
        .build()
        .unwrap_or_default();

    match config.provider.as_str() {
        "openai" if config.api_key.is_some() => Arc::new(OpenAiWordGenerator::new(client, config)),
        "anthropic" if config.api_key.is_some() => {
            Arc::new(AnthropicWordGenerator::new(client, config))
        }
        "mock" => Arc::new(MockWordGenerator),
        other => {
            tracing::warn!(
                provider = other,
                "provedor de IA sem chave configurada; usando gerador local"
            );
            Arc::new(MockWordGenerator)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_valid_payload() {
        let words = parse_words("{\"words\":[\"Aldia\",\"Sir Alonne\"]}").expect("payload válido");
        assert_eq!(words.len(), 2);
    }

    #[test]
    fn rejects_payload_without_words() {
        assert!(parse_words("{\"words\":[]}").is_err());
        assert!(parse_words("desculpe").is_err());
    }

    #[tokio::test]
    async fn mock_generator_never_repeats_used_words() {
        let service = WordService::new(Arc::new(MockWordGenerator), Duration::from_secs(2), 1);
        let mut used_keys: HashSet<String> = HashSet::new();
        let mut used_display: Vec<String> = Vec::new();

        for _ in 0..3 {
            let generated = service
                .generate("Tema qualquer", 8, "pt-BR", &used_display, &used_keys)
                .await
                .expect("geração bem-sucedida");

            assert_eq!(generated.words.len(), 8);
            for word in &generated.words {
                let key = dedupe_key(word);
                assert!(!used_keys.contains(&key), "palavra repetida: {word}");
                used_keys.insert(key);
                used_display.push(word.clone());
            }
        }
    }

    struct AlwaysFailing;

    #[async_trait]
    impl WordGenerator for AlwaysFailing {
        fn name(&self) -> &'static str {
            "failing"
        }

        async fn generate_words(
            &self,
            _request: GenerateWordsRequest,
        ) -> Result<Vec<String>, WordGenerationError> {
            Err(WordGenerationError::Provider("boom".into()))
        }
    }

    #[tokio::test]
    async fn falls_back_when_provider_keeps_failing() {
        let service = WordService::new(Arc::new(AlwaysFailing), Duration::from_secs(1), 1);
        let generated = service
            .generate("Tema", 5, "pt-BR", &[], &HashSet::new())
            .await
            .expect("fallback aplicado");

        assert_eq!(generated.words.len(), 5);
        assert!(generated.warning.is_some());
    }
}
