from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .classifier import extractKeywords, classifyLabel
from .schemas import (
    ClassificationRequest,
    ClassificationResponse,
    GoalKeywordRequest,
    GoalKeywordResponse,
)


app = FastAPI()
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.post("/v1/goals/keywords")
def extract_keywords(request: GoalKeywordRequest) -> GoalKeywordResponse:
    return GoalKeywordResponse(keywords=extractKeywords(request.goal))

@app.post("/v1/classifications")
def classify_label(request: ClassificationRequest) -> ClassificationResponse:
    classified_label = classifyLabel(request.confirmed_keywords, request.main_text)
    return ClassificationResponse(label=classified_label)

@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}
