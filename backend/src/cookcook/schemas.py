from typing import Literal

from pydantic import BaseModel, Field


class GoalKeywordRequest(BaseModel):
    goal: str = Field(min_length=3, max_length=300)


class GoalKeywordResponse(BaseModel):
    keywords: list[str]


class ClassificationRequest(BaseModel):
    confirmed_keywords: list[str] = Field(min_length=1, max_length=20)
    main_text: str = Field(max_length=5000)


class ClassificationResponse(BaseModel):
    label: Literal["related", "unrelated"]
