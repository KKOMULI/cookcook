from pydantic import BaseModel


class GoalKeywordRequest(BaseModel):
    goal: str

class GoalKeywordResponse(BaseModel):
    keywords: list[str]

class ClassificationRequest(BaseModel):
    confirmed_keywords: list[str]
    main_text: str

class ClassificationResponse(BaseModel):
    label: str  #"related"이나 "unrelated"