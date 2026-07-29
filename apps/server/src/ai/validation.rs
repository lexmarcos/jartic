use std::collections::HashSet;

use crate::game::guesses::{dedupe_key, normalize_word};

pub const MIN_WORD_CHARS: usize = 2;
pub const MAX_WORD_CHARS: usize = 40;
pub const MAX_WORD_TOKENS: usize = 4;

/// Lista genérica usada quando o provedor de IA falha repetidamente.
/// São itens fáceis de desenhar e independentes de tema.
pub const FALLBACK_WORDS: &[&str] = &[
    "Guarda-chuva",
    "Bicicleta",
    "Vulcão",
    "Foguete",
    "Girassol",
    "Castelo",
    "Polvo",
    "Sanduíche",
    "Violão",
    "Farol",
    "Dinossauro",
    "Ventilador",
    "Pipoca",
    "Escada",
    "Coqueiro",
    "Robô",
    "Chaleira",
    "Balão",
    "Caveira",
    "Tartaruga",
    "Ampulheta",
    "Melancia",
    "Bússola",
    "Chapéu de bruxa",
    "Ponte",
    "Micro-ondas",
    "Peixe-espada",
    "Trator",
    "Sorvete",
    "Cactos",
    "Máquina de escrever",
    "Paraquedas",
    "Semáforo",
    "Baleia",
    "Fantasma",
    "Sino",
];

/// Remove ruído comum de saídas de LLM: numeração, marcadores, aspas e
/// asteriscos de Markdown.
fn strip_decorations(raw: &str) -> String {
    let mut value = raw.trim().to_string();

    value = value.trim_start_matches(['-', '*', '•', '·']).to_string();

    let digits_prefix: String = value.chars().take_while(|c| c.is_ascii_digit()).collect();
    if !digits_prefix.is_empty() {
        let rest = &value[digits_prefix.len()..];
        let rest_trimmed = rest.trim_start();
        if rest_trimmed.starts_with(['.', ')', '-'])
            || rest.starts_with(' ') && !rest_trimmed.is_empty()
        {
            value = rest_trimmed
                .trim_start_matches(['.', ')', '-'])
                .trim()
                .to_string();
        }
    }

    value = value.replace(['*', '`'], "");
    value = value
        .trim()
        .trim_matches(['"', '\'', '“', '”', '‘', '’'])
        .to_string();

    value = value
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .trim()
        .to_string();

    // Alguns modelos repetem a categoria antes da resposta ("Boss: Smelter
    // Demon"). O jogador deve receber apenas o termo que será adivinhado.
    if let Some((label, answer)) = value.split_once(':') {
        const CATEGORY_LABELS: &[&str] = &[
            "animal",
            "answer",
            "boss",
            "character",
            "chefe",
            "filme",
            "item",
            "local",
            "location",
            "lugar",
            "movie",
            "object",
            "objeto",
            "palavra",
            "personagem",
            "resposta",
            "word",
        ];
        let label_key = normalize_word(label);
        if CATEGORY_LABELS.contains(&label_key.as_str()) {
            value = answer.trim().to_string();
        }
    }

    value
}

fn is_acceptable(word: &str) -> bool {
    let length = word.chars().count();
    if !(MIN_WORD_CHARS..=MAX_WORD_CHARS).contains(&length) {
        return false;
    }
    if word.split(' ').count() > MAX_WORD_TOKENS {
        return false;
    }
    if word.chars().any(|c| c.is_control()) {
        return false;
    }
    if word.contains([':', ';']) {
        return false;
    }
    // Precisa conter ao menos uma letra; itens só com números são inúteis.
    word.chars().any(|c| c.is_alphabetic())
}

/// Normaliza, filtra e deduplica os candidatos devolvidos pela IA.
///
/// `used` contém as chaves de deduplicação já consumidas pela sala.
pub fn sanitize_candidates(
    candidates: Vec<String>,
    used: &HashSet<String>,
    limit: usize,
) -> Vec<String> {
    let mut seen: HashSet<String> = HashSet::new();
    let mut result = Vec::new();

    for candidate in candidates {
        let cleaned = strip_decorations(&candidate);
        if !is_acceptable(&cleaned) {
            continue;
        }

        let key = dedupe_key(&cleaned);
        if key.is_empty() || used.contains(&key) || !seen.insert(key) {
            continue;
        }

        result.push(cleaned);
        if result.len() >= limit {
            break;
        }
    }

    result
}

/// Palavras de reserva que ainda não foram usadas nesta sala.
pub fn fallback_words(used: &HashSet<String>, limit: usize) -> Vec<String> {
    sanitize_candidates(
        FALLBACK_WORDS.iter().map(|word| word.to_string()).collect(),
        used,
        limit,
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn used_set(words: &[&str]) -> HashSet<String> {
        words.iter().map(|word| dedupe_key(word)).collect()
    }

    #[test]
    fn strips_markdown_and_numbering() {
        assert_eq!(strip_decorations("1. **Aldia**"), "Aldia");
        assert_eq!(strip_decorations("- \"Sir Alonne\""), "Sir Alonne");
        assert_eq!(strip_decorations("  The   Last  Giant "), "The Last Giant");
        assert_eq!(strip_decorations("Boss:Smelter Demon"), "Smelter Demon");
        assert_eq!(strip_decorations("Personagem:  Solaire"), "Solaire");
    }

    #[test]
    fn rejects_unknown_labels_instead_of_leaking_them_to_the_game() {
        let result = sanitize_candidates(
            vec![
                "Categoria inventada: Smelter Demon".into(),
                "Smelter Demon".into(),
            ],
            &HashSet::new(),
            2,
        );
        assert_eq!(result, vec!["Smelter Demon"]);
    }

    #[test]
    fn removes_duplicates_and_previously_used_words() {
        let used = used_set(&["aldia"]);
        let result = sanitize_candidates(
            vec![
                "Aldia".into(),
                "ALDIA".into(),
                "Sir Alonne".into(),
                "sir  alonne".into(),
                "The Pursuer".into(),
            ],
            &used,
            10,
        );
        assert_eq!(result, vec!["Sir Alonne", "The Pursuer"]);
    }

    #[test]
    fn treats_plural_as_the_same_word() {
        let used = used_set(&["Muralha"]);
        let result = sanitize_candidates(vec!["Muralhas".into()], &used, 10);
        assert!(result.is_empty());
    }

    #[test]
    fn rejects_long_or_empty_entries() {
        let long = "a".repeat(MAX_WORD_CHARS + 1);
        let result = sanitize_candidates(
            vec![long, "".into(), "  ".into(), "12345".into(), "Ok".into()],
            &HashSet::new(),
            10,
        );
        assert_eq!(result, vec!["Ok"]);
    }

    #[test]
    fn respects_the_limit() {
        let result = sanitize_candidates(
            vec!["Um".into(), "Dois".into(), "Tres".into()],
            &HashSet::new(),
            2,
        );
        assert_eq!(result.len(), 2);
    }

    #[test]
    fn fallback_skips_used_words() {
        let used = used_set(&[FALLBACK_WORDS[0]]);
        let words = fallback_words(&used, 5);
        assert_eq!(words.len(), 5);
        assert!(!words.contains(&FALLBACK_WORDS[0].to_string()));
    }
}
