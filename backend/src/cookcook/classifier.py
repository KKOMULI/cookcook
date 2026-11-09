"""Backend developer's binary, body-only API."""
from .semantic import classifyLabel, extractKeywords


def extract_keywords(goal: str, limit: int = 5) -> list[str]:
    return extractKeywords(goal)[:limit]


def classify(keywords: list[str], main_text: str) -> dict:
    return {"label": classifyLabel(keywords, main_text)}
