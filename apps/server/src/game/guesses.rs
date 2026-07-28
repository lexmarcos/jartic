use unicode_normalization::{char::is_combining_mark, UnicodeNormalization};

/// Normalização canônica usada tanto para comparar palpites quanto para
/// deduplicar palavras vindas da IA.
///
/// Aplica: `trim`, minúsculas, remoção de acentos, troca de pontuação por
/// espaço e colapso de espaços repetidos.
pub fn normalize_word(value: &str) -> String {
    let folded: String = value
        .trim()
        .to_lowercase()
        .nfd()
        .filter(|character| !is_combining_mark(*character))
        .map(|character| {
            if character.is_alphanumeric() {
                character
            } else {
                ' '
            }
        })
        .collect();

    folded.split_whitespace().collect::<Vec<_>>().join(" ")
}

/// Chave mais agressiva, usada apenas para impedir repetições de palavras.
///
/// Além da normalização, ignora espaços e a marca de plural, de modo que
/// "As Muralhas" e "a muralha" colidam.
pub fn dedupe_key(value: &str) -> String {
    normalize_word(value)
        .split(' ')
        .map(|token| {
            let mut singular = token;
            while singular.len() > 3 && singular.ends_with('s') {
                singular = &singular[..singular.len() - 1];
            }
            singular
        })
        .collect()
}

/// Distância de edição limitada — usada só para o aviso "quase lá".
fn levenshtein(a: &str, b: &str) -> usize {
    let source: Vec<char> = a.chars().collect();
    let target: Vec<char> = b.chars().collect();
    if source.is_empty() {
        return target.len();
    }
    if target.is_empty() {
        return source.len();
    }

    let mut previous: Vec<usize> = (0..=target.len()).collect();
    let mut current = vec![0usize; target.len() + 1];

    for (i, source_char) in source.iter().enumerate() {
        current[0] = i + 1;
        for (j, target_char) in target.iter().enumerate() {
            let cost = usize::from(source_char != target_char);
            current[j + 1] = (previous[j + 1] + 1)
                .min(current[j] + 1)
                .min(previous[j] + cost);
        }
        std::mem::swap(&mut previous, &mut current);
    }

    previous[target.len()]
}

/// Acerto exato após normalização. Também aceita a mesma sequência de letras
/// sem espaços ("sir alonne" == "siralonne"), mas nunca correspondência
/// parcial.
pub fn is_correct_guess(guess: &str, word: &str) -> bool {
    let normalized_guess = normalize_word(guess);
    if normalized_guess.is_empty() {
        return false;
    }
    let normalized_word = normalize_word(word);
    if normalized_guess == normalized_word {
        return true;
    }

    let compact_guess: String = normalized_guess.chars().filter(|c| *c != ' ').collect();
    let compact_word: String = normalized_word.chars().filter(|c| *c != ' ').collect();
    compact_guess == compact_word
}

/// Palpite errado, porém a um ou dois caracteres da resposta.
pub fn is_close_guess(guess: &str, word: &str) -> bool {
    let normalized_guess = normalize_word(guess);
    let normalized_word = normalize_word(word);
    if normalized_guess.is_empty() || normalized_guess == normalized_word {
        return false;
    }

    let length = normalized_word.chars().count();
    let tolerance = if length >= 9 {
        2
    } else if length >= 5 {
        1
    } else {
        return false;
    };

    levenshtein(&normalized_guess, &normalized_word) <= tolerance
}

/// Evita que o desenhista (ou quem já acertou) entregue a resposta no chat.
pub fn reveals_word(text: &str, word: &str) -> bool {
    let normalized_text = normalize_word(text);
    let normalized_word = normalize_word(word);
    if normalized_word.is_empty() {
        return false;
    }
    if normalized_text.contains(&normalized_word) {
        return true;
    }
    // Também bloqueia quando cada parte da palavra aparece isolada.
    normalized_word
        .split(' ')
        .filter(|part| part.chars().count() >= 4)
        .any(|part| normalized_text.split(' ').any(|token| token == part))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn normalizes_case_accents_and_spacing() {
        assert_eq!(normalize_word("  Ônibus   Escolar! "), "onibus escolar");
        assert_eq!(normalize_word("SIR ALONNE"), "sir alonne");
        assert_eq!(normalize_word("coração"), "coracao");
    }

    #[test]
    fn dedupe_key_collapses_plural_and_spaces() {
        assert_eq!(dedupe_key("As Muralhas"), dedupe_key("as  muralha"));
        assert_eq!(dedupe_key("Muralhas"), dedupe_key("muralha"));
        assert_eq!(dedupe_key("Gatos Pretos"), dedupe_key("gato preto"));
        assert_eq!(dedupe_key("The Last Giant"), "thelastgiant");
        assert_ne!(dedupe_key("gato"), dedupe_key("rato"));
    }

    #[test]
    fn accepts_only_full_matches() {
        assert!(is_correct_guess("Coracao", "coração"));
        assert!(is_correct_guess("siralonne", "Sir Alonne"));
        assert!(!is_correct_guess("alonne", "Sir Alonne"));
        assert!(!is_correct_guess("", "Sir Alonne"));
    }

    #[test]
    fn detects_close_guesses_without_accepting_them() {
        assert!(is_close_guess("aldiaa", "Aldia"));
        assert!(!is_close_guess("aldia", "Aldia"));
        assert!(!is_close_guess("zzz", "Aldia"));
    }

    #[test]
    fn blocks_messages_that_reveal_the_word() {
        assert!(reveals_word("é o pursuer galera", "The Pursuer"));
        assert!(reveals_word("The Last Giant", "the last giant"));
        assert!(!reveals_word("olha o formato", "The Last Giant"));
    }
}
