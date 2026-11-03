from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .classifier import classify, extract_keywords
from .schemas import (
    ClassificationRequest,
    ClassificationResponse,
    GoalKeywordRequest,
    GoalKeywordResponse,
)

app = FastAPI(
    title="cookcook API",
    version="0.1.0",
    description="Goal keyword suggestions and explainable page relevance baseline.",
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
    return GoalKeywordResponse(goal=request.goal, keywords=extract_keywords(request.goal))


@app.post("/v1/classifications", response_model=ClassificationResponse)
def classify_page(request: ClassificationRequest) -> ClassificationResponse:
    result = classify(
        goal=request.goal,
        keywords=request.confirmed_keywords,
        url=str(request.page.url),
        title=request.page.title,
        headings=request.page.headings,
        main_text=request.page.main_text,
    )
    return ClassificationResponse(**result)
