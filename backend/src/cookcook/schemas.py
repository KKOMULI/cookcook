from typing import Literal

from pydantic import BaseModel, Field, HttpUrl, field_validator


class GoalKeywordRequest(BaseModel):
    goal: str = Field(min_length=3, max_length=300)


class GoalKeywordResponse(BaseModel):
    goal: str
    keywords: list[str]


class PageSnapshot(BaseModel):
    url: HttpUrl
    title: str = Field(default="", max_length=300)
    headings: list[str] = Field(default_factory=list, max_length=30)
    main_text: str = Field(default="", max_length=5000)

    @field_validator("headings")
    @classmethod
    def bound_heading_lengths(cls, headings: list[str]) -> list[str]:
        return [heading[:200] for heading in headings]


class ClassificationRequest(BaseModel):
    goal: str = Field(min_length=3, max_length=300)
    confirmed_keywords: list[str] = Field(min_length=1, max_length=20)
    page: PageSnapshot


class ClassificationResponse(BaseModel):
    label: Literal["related", "unrelated", "uncertain"]
    confidence: float = Field(ge=0, le=1)
    reason: str
    matched_keywords: list[str]
    normalized_url: str
