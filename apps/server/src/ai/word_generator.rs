use std::{
    collections::{HashSet, VecDeque},
    sync::Arc,
    time::{Duration, Instant},
};

use async_trait::async_trait;
use parking_lot::Mutex;
use rand::seq::SliceRandom;
use serde::Deserialize;
use serde_json::json;
use tokio::sync::{OwnedSemaphorePermit, Semaphore};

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
        401 | 403 => return WordGenerationError::Unauthorized,
        429 => return WordGenerationError::RateLimited,
        _ => {}
    }

    let normalized = body.to_lowercase();
    if normalized.contains("content_filter")
        || normalized.contains("content policy")
        || normalized.contains("safety policy")
        || normalized.contains("refusal")
        || normalized.contains("refused")
    {
        return WordGenerationError::Refused;
    }

    WordGenerationError::Provider(format!(
        "status {} — {}",
        status,
        body.chars().take(200).collect::<String>()
    ))
}

/// Teto de itens pedidos em uma única chamada. Acima disso os modelos começam
/// a inventar para preencher a lista, o que é pior que devolver menos.
const MAX_REQUESTED_WORDS: usize = 48;

/// Quantos itens pedir ao provedor para entregar `amount` palavras jogáveis.
///
/// Boa parte do que a IA devolve morre em `sanitize_candidates`: repetições,
/// rótulos de categoria, itens longos demais e termos já usados na sala. Pedir
/// com folga custa poucos tokens de saída e evita cair na lista de reserva por
/// faltar uma ou duas palavras.
fn request_amount(amount: usize) -> usize {
    (amount + amount / 2 + 6).min(MAX_REQUESTED_WORDS)
}

/// Sorteia os candidatos antes de cortar o excedente.
///
/// Os modelos listam os itens mais óbvios primeiro e `sanitize_candidates`
/// descarta o que sobra pelo fim. Sem sortear, a folga pedida em
/// `request_amount` seria inútil: duas salas com o mesmo tema receberiam quase
/// sempre as mesmas palavras, na mesma ordem.
fn shuffled(mut candidates: Vec<String>) -> Vec<String> {
    candidates.shuffle(&mut rand::thread_rng());
    candidates
}

/// `thinking` é uma extensão da DeepSeek à API da OpenAI; mandar esse campo
/// para outro provedor compatível pode virar HTTP 400.
fn supports_thinking_toggle(base_url: &str) -> bool {
    base_url.to_lowercase().contains("deepseek")
}

fn looks_like_refusal(content: &str) -> bool {
    let normalized = content.trim().to_lowercase().replace(['’', '‘'], "'");
    [
        "não posso ajudar",
        "não posso atender",
        "não posso cumprir",
        "não posso fornecer",
        "não posso gerar",
        "não consigo ajudar",
        "não consigo fornecer",
        "i can't assist",
        "i can't comply",
        "i cannot assist",
        "i cannot comply",
        "i can't provide",
        "i cannot provide",
        "i can't generate",
        "i cannot generate",
        "unable to comply",
    ]
    .iter()
    .any(|marker| normalized.contains(marker))
}

// ---------------------------------------------------------------------------
// Provedor compatível com a API de chat da OpenAI
// ---------------------------------------------------------------------------

pub struct OpenAiWordGenerator {
    client: reqwest::Client,
    api_key: String,
    model: String,
    base_url: String,
    /// Os modelos DeepSeek V4 ligam o modo de raciocínio por padrão. Listar
    /// palavras desenháveis não precisa disso: só custa latência e tokens de
    /// saída, e ainda atrapalha o `response_format` JSON.
    disable_thinking: bool,
}

impl OpenAiWordGenerator {
    pub fn new(client: reqwest::Client, config: &AiConfig) -> Self {
        let base_url = config
            .base_url
            .clone()
            .unwrap_or_else(|| "https://api.openai.com/v1".to_string());

        Self {
            client,
            api_key: config.api_key.clone().unwrap_or_default(),
            model: if config.model.is_empty() {
                "gpt-4o-mini".to_string()
            } else {
                config.model.clone()
            },
            disable_thinking: supports_thinking_toggle(&base_url),
            base_url,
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

        let mut body = json!({
            "model": self.model,
            "response_format": { "type": "json_object" },
            "messages": [
                { "role": "system", "content": build_system_prompt(&request.language) },
                { "role": "user", "content": build_user_prompt(&request) }
            ]
        });

        if self.disable_thinking {
            body["thinking"] = json!({ "type": "disabled" });
        }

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

        let choice = &parsed["choices"][0];
        if choice["finish_reason"].as_str() == Some("content_filter")
            || choice["message"]["refusal"].as_str().is_some()
        {
            return Err(WordGenerationError::Refused);
        }

        let content = choice["message"]["content"]
            .as_str()
            .ok_or_else(|| WordGenerationError::InvalidResponse("conteúdo ausente".into()))?;

        if looks_like_refusal(content) {
            return Err(WordGenerationError::Refused);
        }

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
            "max_tokens": 2048,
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
            return Err(WordGenerationError::Refused);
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

        if looks_like_refusal(content) {
            return Err(WordGenerationError::Refused);
        }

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
    requests_per_minute: usize,
    request_times: Mutex<VecDeque<Instant>>,
    concurrent_requests: Arc<Semaphore>,
}

pub struct GeneratedWords {
    pub words: Vec<String>,
    /// Preenchido quando a lista veio do fallback local.
    pub warning: Option<String>,
}

impl WordService {
    #[cfg(test)]
    pub fn new(generator: Arc<dyn WordGenerator>, timeout: Duration, max_retries: u32) -> Self {
        Self::with_limits(generator, timeout, max_retries, 20, 3)
    }

    pub fn with_limits(
        generator: Arc<dyn WordGenerator>,
        timeout: Duration,
        max_retries: u32,
        requests_per_minute: usize,
        max_concurrent_requests: usize,
    ) -> Self {
        Self {
            generator,
            timeout,
            max_retries,
            requests_per_minute: requests_per_minute.max(1),
            request_times: Mutex::new(VecDeque::new()),
            concurrent_requests: Arc::new(Semaphore::new(max_concurrent_requests.max(1))),
        }
    }

    pub fn provider_name(&self) -> &'static str {
        self.generator.name()
    }

    /// Reserva orçamento global antes de uma chamada externa. O limite inclui
    /// retries, pois cada tentativa também consome cota do provedor.
    fn reserve_provider_request(&self) -> Result<OwnedSemaphorePermit, WordGenerationError> {
        let permit = self
            .concurrent_requests
            .clone()
            .try_acquire_owned()
            .map_err(|_| WordGenerationError::RateLimited)?;

        let now = Instant::now();
        let mut requests = self.request_times.lock();
        while requests
            .front()
            .is_some_and(|started| now.duration_since(*started) >= Duration::from_secs(60))
        {
            requests.pop_front();
        }
        if requests.len() >= self.requests_per_minute {
            return Err(WordGenerationError::RateLimited);
        }
        requests.push_back(now);

        Ok(permit)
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
        // As tentativas se somam: uma resposta curta deixa de ser desperdício e
        // vira estoque para a próxima.
        let mut pool: Vec<String> = Vec::new();

        for attempt in 0..=self.max_retries {
            let permit = match self.reserve_provider_request() {
                Ok(permit) => permit,
                Err(error) => {
                    tracing::warn!(
                        provider = self.generator.name(),
                        "limite local de chamadas à IA atingido"
                    );
                    last_error = Some(error);
                    break;
                }
            };

            let request = GenerateWordsRequest {
                theme: theme.to_string(),
                amount: request_amount(amount),
                previously_used_words: previously_used.to_vec(),
                language: language.to_string(),
            };

            let outcome =
                tokio::time::timeout(self.timeout, self.generator.generate_words(request)).await;
            drop(permit);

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
                    pool.extend(candidates);
                    let words = sanitize_candidates(shuffled(pool.clone()), used_keys, amount);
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

        // O que a IA entregou pertence ao tema pedido e vale mais que a lista
        // genérica, mesmo sem completar o lote: aproveitamos tudo e preenchemos
        // apenas o buraco que sobrou.
        let from_ai = sanitize_candidates(shuffled(pool), used_keys, amount);
        if !from_ai.is_empty() {
            let obtained = from_ai.len();
            let missing = amount.saturating_sub(obtained);

            let mut used_with_partial = used_keys.clone();
            used_with_partial.extend(from_ai.iter().map(|word| dedupe_key(word)));

            let mut words = from_ai;
            words.extend(fallback_words(&used_with_partial, missing));

            if words.len() >= amount {
                tracing::warn!(
                    obtained,
                    missing,
                    "completando o lote com a lista de reserva"
                );
                return Ok(GeneratedWords {
                    words,
                    warning: Some(
                        "A IA devolveu poucas palavras deste tema. Completamos a rodada com algumas genéricas."
                            .to_string(),
                    ),
                });
            }
        }

        let fallback_warning = match last_error.as_ref() {
            Some(WordGenerationError::Refused) => {
                "É qualquer assunto, mas esse aí é demais também. Vamos de palavras aleatórias desta vez."
            }
            Some(WordGenerationError::RateLimited) => {
                "A IA está recebendo pedidos demais. Vamos de palavras aleatórias desta vez."
            }
            _ => "A IA não respondeu a tempo. Jogando com uma lista genérica desta vez.",
        };

        let fallback = fallback_words(used_keys, amount);
        if fallback.len() >= amount {
            tracing::warn!("usando lista de palavras de reserva");
            return Ok(GeneratedWords {
                words: fallback,
                warning: Some(fallback_warning.to_string()),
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

    #[test]
    fn detects_plain_text_refusals() {
        assert!(looks_like_refusal(
            "Desculpe, não posso gerar esse conteúdo."
        ));
        assert!(looks_like_refusal("I cannot assist with that request."));
        assert!(looks_like_refusal("I’m sorry, but I can’t comply."));
        assert!(!looks_like_refusal("{\"words\":[\"Smelter Demon\"]}"));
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

    #[tokio::test]
    async fn local_rate_limit_prevents_extra_provider_calls() {
        use std::sync::atomic::{AtomicUsize, Ordering};

        struct CountingGenerator(Arc<AtomicUsize>);

        #[async_trait]
        impl WordGenerator for CountingGenerator {
            fn name(&self) -> &'static str {
                "counting"
            }

            async fn generate_words(
                &self,
                _request: GenerateWordsRequest,
            ) -> Result<Vec<String>, WordGenerationError> {
                self.0.fetch_add(1, Ordering::SeqCst);
                Ok(FALLBACK_WORDS
                    .iter()
                    .take(8)
                    .map(|word| word.to_string())
                    .collect())
            }
        }

        let calls = Arc::new(AtomicUsize::new(0));
        let service = WordService::with_limits(
            Arc::new(CountingGenerator(calls.clone())),
            Duration::from_secs(1),
            0,
            1,
            1,
        );

        service
            .generate("Tema", 2, "pt-BR", &[], &HashSet::new())
            .await
            .expect("primeira geração");
        let second = service
            .generate("Outro tema", 2, "pt-BR", &[], &HashSet::new())
            .await
            .expect("fallback local");

        assert_eq!(calls.load(Ordering::SeqCst), 1);
        assert!(second
            .warning
            .as_deref()
            .is_some_and(|message| message.contains("pedidos demais")));
    }

    #[test]
    fn requests_extra_items_to_survive_validation() {
        assert_eq!(request_amount(24), 42);
        assert_eq!(request_amount(4), 12);
        assert_eq!(request_amount(100), MAX_REQUESTED_WORDS);
    }

    #[test]
    fn only_deepseek_gets_the_thinking_toggle() {
        // As duas formas aceitas pela DeepSeek, com e sem o sufixo `/v1`.
        assert!(supports_thinking_toggle("https://api.deepseek.com"));
        assert!(supports_thinking_toggle("https://api.deepseek.com/v1"));
        assert!(!supports_thinking_toggle("https://api.openai.com/v1"));
    }

    #[tokio::test]
    async fn keeps_theme_words_and_completes_only_the_gap() {
        struct ShortGenerator;

        #[async_trait]
        impl WordGenerator for ShortGenerator {
            fn name(&self) -> &'static str {
                "short"
            }

            async fn generate_words(
                &self,
                _request: GenerateWordsRequest,
            ) -> Result<Vec<String>, WordGenerationError> {
                Ok(vec!["Aldia".into(), "Sir Alonne".into()])
            }
        }

        let service = WordService::new(Arc::new(ShortGenerator), Duration::from_secs(1), 1);
        let generated = service
            .generate("Bosses de Dark Souls 2", 5, "pt-BR", &[], &HashSet::new())
            .await
            .expect("lote completado");

        assert_eq!(generated.words.len(), 5);
        // A ordem depende do sorteio; o que importa é nada do tema ter sumido.
        for word in ["Aldia", "Sir Alonne"] {
            assert!(
                generated.words.iter().any(|item| item == word),
                "palavra do tema descartada: {word}"
            );
        }
        assert!(generated
            .warning
            .as_deref()
            .is_some_and(|message| message.contains("poucas palavras")));
    }

    #[tokio::test]
    async fn the_same_theme_does_not_always_yield_the_same_words() {
        struct WideGenerator;

        #[async_trait]
        impl WordGenerator for WideGenerator {
            fn name(&self) -> &'static str {
                "wide"
            }

            async fn generate_words(
                &self,
                _request: GenerateWordsRequest,
            ) -> Result<Vec<String>, WordGenerationError> {
                Ok(FALLBACK_WORDS.iter().map(|word| word.to_string()).collect())
            }
        }

        let service = WordService::new(Arc::new(WideGenerator), Duration::from_secs(1), 0);
        let mut seen: HashSet<String> = HashSet::new();

        for _ in 0..5 {
            let generated = service
                .generate("Tema", 4, "pt-BR", &[], &HashSet::new())
                .await
                .expect("geração bem-sucedida");
            seen.extend(generated.words);
        }

        // Sem sorteio, as cinco chamadas devolveriam exatamente as mesmas 4
        // primeiras palavras da lista.
        assert!(
            seen.len() > 4,
            "as palavras escolhidas não variaram: {seen:?}"
        );
    }

    #[tokio::test]
    async fn sums_partial_responses_across_attempts() {
        use std::sync::atomic::{AtomicUsize, Ordering};

        struct DrippingGenerator(AtomicUsize);

        #[async_trait]
        impl WordGenerator for DrippingGenerator {
            fn name(&self) -> &'static str {
                "dripping"
            }

            async fn generate_words(
                &self,
                _request: GenerateWordsRequest,
            ) -> Result<Vec<String>, WordGenerationError> {
                let call = self.0.fetch_add(1, Ordering::SeqCst);
                Ok(FALLBACK_WORDS
                    .iter()
                    .skip(call * 3)
                    .take(3)
                    .map(|word| word.to_string())
                    .collect())
            }
        }

        let service = WordService::new(
            Arc::new(DrippingGenerator(AtomicUsize::new(0))),
            Duration::from_secs(1),
            1,
        );
        let generated = service
            .generate("Tema", 6, "pt-BR", &[], &HashSet::new())
            .await
            .expect("lote somado entre tentativas");

        assert_eq!(generated.words.len(), 6);
        assert!(generated.warning.is_none());
    }

    #[tokio::test]
    async fn refusal_uses_the_comic_fallback_message_without_retrying() {
        struct RefusingGenerator;

        #[async_trait]
        impl WordGenerator for RefusingGenerator {
            fn name(&self) -> &'static str {
                "refusing"
            }

            async fn generate_words(
                &self,
                _request: GenerateWordsRequest,
            ) -> Result<Vec<String>, WordGenerationError> {
                Err(WordGenerationError::Refused)
            }
        }

        let service = WordService::new(Arc::new(RefusingGenerator), Duration::from_secs(1), 2);
        let generated = service
            .generate("Tema recusado", 4, "pt-BR", &[], &HashSet::new())
            .await
            .expect("fallback local");

        assert_eq!(generated.words.len(), 4);
        assert!(generated
            .warning
            .as_deref()
            .is_some_and(|message| message.contains("esse aí é demais")));
    }
}
