//! A spoken (or typed) yes or no to the card a chat is waiting on (speech-only Hope, the user's
//! choice 2026-12-16): the whole message must be a plain answer, in English, Hindi or Hinglish.
//! Anything more ("yes, but send it to Bob") isn't an answer: the card stays open.

/// "once" for a yes, "deny" for a no (App::respond), or None when `text` isn't just an answer.
pub fn answer(text: &str) -> Option<&'static str> {
    let words = words(text);
    if phrases(&words, YES) {
        Some("once")
    } else if phrases(&words, NO) {
        Some("deny")
    } else {
        None
    }
}

/// A yes, phrase by phrase ("please" and "ji" only go with one).
const YES: &[&str] = &[
    "yes", "yeah", "yep", "yup", "sure", "ok", "okay", "go ahead", "do it", "allow", "allow it", "allow once", "approve",
    "allowed", "approved", "you can", "go on", "continue", "proceed", "alright", "all right", "fine", "go for it",
    "allow all", "allow everything", "chalo", "haan", "han", "theek hai", "thik hai", "kar do", "हाँ", "हां", "ठीक है", "कर दो",
];
const NO: &[&str] = &[
    "no", "nope", "nah", "dont", "do not", "dont do it", "stop", "cancel", "deny", "dont allow", "not allowed", "nahi", "nahin",
    "nahi karo", "mat karo", "rehne do", "नहीं", "नही", "मत करो", "रहने दो",
];
/// Said with an answer, never one by themselves.
const EXTRA: &[&str] = &["please", "ji", "जी", "thanks", "thank you"];
const FILLERS: &[&str] = &["uh", "um", "er", "ah", "hmm", "oh"];

/// Lower case, apostrophes dropped ("don't" is "dont"), other punctuation as spaces. Devanagari's
/// vowel signs stay (they aren't alphanumeric to Rust); its full stops (। ॥) go.
fn words(text: &str) -> Vec<String> {
    let clean: String = text
        .to_lowercase()
        .chars()
        .filter(|c| !matches!(c, '\'' | '\u{2019}'))
        .map(|c| {
            let devanagari = ('\u{0900}'..='\u{097F}').contains(&c) && !matches!(c, '\u{0964}' | '\u{0965}');
            if c.is_alphanumeric() || devanagari { c } else { ' ' }
        })
        .collect();
    clean.split_whitespace().map(str::to_string).collect()
}

/// Whether `words` is nothing but phrases from `set` (at least one), with fillers first and
/// "please", "ji" or "thanks" anywhere.
fn phrases(words: &[String], set: &[&str]) -> bool {
    let mut i = 0;
    while i < words.len() && FILLERS.contains(&words[i].as_str()) {
        i += 1;
    }
    let mut answered = false;
    'outer: while i < words.len() {
        // The longest phrase that fits here first ("dont do it" before "dont").
        let (mut best, mut is_answer) = (0, false);
        for (p, answers) in set.iter().map(|p| (p, true)).chain(EXTRA.iter().map(|p| (p, false))) {
            let n = p.split(' ').count();
            if n > best && words.len() - i >= n && words[i..i + n].iter().map(String::as_str).eq(p.split(' ')) {
                (best, is_answer) = (n, answers);
            }
        }
        if best == 0 {
            break 'outer;
        }
        answered |= is_answer;
        i += best;
    }
    answered && i == words.len()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn plain_yes_and_no_answer_the_card() {
        for t in [
            "yes", "Yes.", "YES!", "yeah", "yep", "yup", "sure", "ok", "Okay.", "go ahead", "do it", "allow", "allow it",
            "allow once", "approve", "yes please", "Yes, go ahead.", "uh, yes", "yes do it", "haan", "Haan ji", "ji haan",
            "theek hai", "thik hai", "kar do", "haan kar do", "हाँ", "हां", "ठीक है", "हाँ कर दो",
            // Heard live 2026-12-17: "Yes, allowed." was held as a new question.
            "Yes, allowed.", "Yes, allowed. Yes, allowed.", "allowed", "approved", "yes approved", "yes you can",
            "go on", "continue", "proceed", "alright", "all right", "fine", "go for it", "yes allow", "allow all",
            "allow everything", "haan allow", "chalo", "haan chalo",
        ] {
            assert_eq!(answer(t), Some("once"), "{t}");
        }
        for t in [
            "no", "No.", "nope", "nah", "no thanks", "no, don't", "don't", "do not", "don't do it", "dont", "stop", "cancel",
            "deny", "don't allow", "not allowed", "no, not allowed", "um no", "nahi", "nahin", "nahi karo", "mat karo", "rehne do", "नहीं", "मत करो", "रहने दो",
        ] {
            assert_eq!(answer(t), Some("deny"), "{t}");
        }
    }

    #[test]
    fn anything_more_than_an_answer_is_not_one() {
        for t in [
            "", "   ", "yes but send it to Bob instead", "no wait, open Safari", "what is it?", "maybe", "yesterday",
            "nobody", "okay so change the subject first", "is it safe?", "yes no", "no yes", "stop the music",
            "cancel my meeting", "do it tomorrow", "sure, and also email Dana", "haan lekin Bob ko bhejo",
        ] {
            assert_eq!(answer(t), None, "{t:?}");
        }
    }
}
