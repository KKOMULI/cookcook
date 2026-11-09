from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .classifier import classify, extract_keywords
from .semantic import get_kiwi, get_models
from .schemas import (
    ClassificationRequest,
    ClassificationResponse,
    GoalKeywordRequest,
    GoalKeywordResponse,
)

@asynccontextmanager
async def lifespan(app: FastAPI):
    # Load before accepting requests: the extension has a 15-second fetch limit.
    get_kiwi().tokenize("준비")
    get_models()
    yield


app = FastAPI(
    title="cookcook API",
    version="0.2.0",
    description="Kiwi keywords and Korean/English vector relevance with the extension-compatible API.",
    lifespan=lifespan,
)
app.add_middleware(
    CORSMiddleware,
    allow_origin_regex=r"chrome-extension://[a-p]{32}",
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/v1/goals/keywords", response_model=GoalKeywordResponse)
def suggest_goal_keywords(request: GoalKeywordRequest) -> GoalKeywordResponse:
    return GoalKeywordResponse(keywords=extract_keywords(request.goal))


@app.post("/v1/classifications", response_model=ClassificationResponse)
def classify_page(request: ClassificationRequest) -> ClassificationResponse:
    result = classify(
        keywords=request.confirmed_keywords,
        main_text=request.main_text,
    )
    return ClassificationResponse(**result)
