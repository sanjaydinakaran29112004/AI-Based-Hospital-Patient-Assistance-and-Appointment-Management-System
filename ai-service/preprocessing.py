import re

# Built-in lightweight English stopwords (preserving administrative question words)
_BASIC_STOPWORDS = {
    "a", "an", "the", "and", "or", "but", "if", "of", "at", "by", "for", "with",
    "about", "to", "from", "in", "out", "on", "off", "over", "under", "again",
    "then", "once", "here", "there", "all", "any", "both", "each", "few", "more",
    "most", "other", "some", "such", "no", "nor", "not", "only", "own", "same",
    "so", "than", "too", "very", "s", "t", "just", "don", "now", "i", "me", "my",
    "we", "our", "you", "your", "it", "its", "they", "them", "this", "that",
}


def preprocess_text(text: str) -> str:
    """
    Normalize, tokenize, remove punctuation and non-essential stopwords.
    Uses pure-Python fallback if NLTK corpus files are unavailable offline.
    """
    if not text or not isinstance(text, str):
        return ""

    cleaned = re.sub(r"[^a-zA-Z0-9\s]", " ", text.lower()).strip()
    if not cleaned:
        return ""

    tokens = cleaned.split()
    filtered = [tok for tok in tokens if tok not in _BASIC_STOPWORDS]
    return " ".join(filtered) if filtered else cleaned
