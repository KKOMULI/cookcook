import re
from urllib.parse import urlsplit, urlunsplit


TOKEN_RE = re.compile(r"[가-힣A-Za-z0-9]{2,}")
STOP_WORDS = {
    "그리고", "하지만", "위해서", "통해서", "대한", "관련", "하는", "하기", "있는",
    "에서", "으로", "에게", "부터", "까지", "the", "and", "for", "with", "that",
    "this", "from", "into", "about", "your", "you", "are",
}


def tokenize(text: str) -> list[str]:
    return [token.casefold() for token in TOKEN_RE.findall(text) if token.casefold() not in STOP_WORDS]


def extract_keywords(goal: str, limit: int = 8) -> list[str]:
    """Return frequent, human-reviewable words as a dependency-free baseline."""
    counts: dict[str, int] = {}
    for token in tokenize(goal):
        counts[token] = counts.get(token, 0) + 1
    return sorted(counts, key=lambda token: (-counts[token], -len(token), token))[:limit]


def normalize_url(url: str) -> str:
    parts = urlsplit(url)
    return urlunsplit((parts.scheme, parts.netloc, parts.path[:300], "", ""))


def classify(goal: str, keywords: list[str], url: str, title: str, headings: list[str], main_text: str) -> dict:
    """Explainable lexical baseline. Semantic ambiguity deliberately maps to uncertain."""
    normalized_keywords = list(dict.fromkeys(tokenize(" ".join(keywords))))
    page_text = " ".join([title, *headings, main_text[:5000]])
    page_tokens = set(tokenize(page_text))
    matched = [keyword for keyword in normalized_keywords if keyword in page_tokens]
    coverage = len(matched) / max(len(normalized_keywords), 1)
    has_context = len(page_tokens) >= 4

    if not has_context:
        label, confidence, reason = "uncertain", 0.35, "페이지에서 판단할 텍스트가 충분하지 않습니다."
    elif coverage >= 0.5 and len(matched) >= 2:
        label, confidence, reason = "related", min(0.95, 0.65 + coverage * 0.3), "목표 키워드가 페이지 내용에서 여러 개 확인됩니다."
    elif coverage == 0 and len(normalized_keywords) >= 2:
        label, confidence, reason = "uncertain", 0.45, "목표 키워드와 직접 겹치지 않아 문맥 판단이 필요합니다."
    elif coverage > 0:
        label, confidence, reason = "uncertain", 0.5, "일부 목표 키워드만 확인되어 판단을 보류합니다."
    else:
        label, confidence, reason = "uncertain", 0.4, "키워드만으로 관련성을 확정하기 어렵습니다."

    return {
        "label": label,
        "confidence": round(confidence, 2),
        "reason": reason,
        "matched_keywords": matched,
        "normalized_url": normalize_url(url),
    }
