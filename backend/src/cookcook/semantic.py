from functools import lru_cache
import os
from pathlib import Path

import numpy as np
import re


@lru_cache(maxsize=1)
def get_kiwi():
    from kiwipiepy import Kiwi
    return Kiwi()

#문장을 단어들로 추출
def extractKeywords(goal: str) -> list[str]:
    tokens = get_kiwi().tokenize(goal)
    # Keep the teammate's POS selection, but preserve order for editable UI fields.
    return list(dict.fromkeys(token.form for token in tokens if token.tag in ['NNG', 'NNP', 'SL']))


#vectors 초기화
@lru_cache(maxsize=1)
def get_models():
    from gensim.models import KeyedVectors
    base_path = Path(os.environ.get("COOKCOOK_VECTOR_DIR", Path(__file__).resolve().parents[2] / "vectors"))
    return {lang: KeyedVectors.load(str(base_path / f"wiki.{lang}.align.f16.kv"), mmap='r') for lang in ["ko", "en"]}


#임시 threshold
STRONG_THRESHOLD = 0.50
MODERATE_THRESHOLD = 0.30
TARGET_STRONG_CNT = 1
TARGET_MODERATE_CNT = 3

def classifyLabel(keywords: list[str], main_text: str) -> str:
    #키워드 단어들 벡터
    keyword_vectors = []
    for keyword in keywords:
        word_vector = get_vector(keyword)

        if word_vector is not None:
            keyword_vectors.append(word_vector)

    # The backend contract defines a binary decision, including no-match cases.
    if not keyword_vectors:
        return "unrelated"

    #웹의 각 word 점수 : 키워드 중 가장 유사한 키워드와의 유사도만을 사용
    word_scores = {}
    for word in extractKeywords(main_text):
        word_vector = get_vector(word)

        if word_vector is not None:
            word_scores[word] = -1
            for keyword_vector in keyword_vectors:
                word_scores[word] = max(word_scores[word], cosine_similarity(word_vector, keyword_vector))

    if not word_scores:
        return "unrelated"

    #웹 단어들 중 키워드와 유사한 단어 개수
    strongCnt, moderateCnt = 0, 0
    for score in word_scores.values():
        if (score >= STRONG_THRESHOLD):
            strongCnt += 1
        if (score >= MODERATE_THRESHOLD):
            moderateCnt += 1

    if strongCnt >= TARGET_STRONG_CNT:
        return "related"
    if moderateCnt >= TARGET_MODERATE_CNT:
        return "related"
    return "unrelated"


def get_vector(word: str) -> np.ndarray | None:
    if re.search(r"[가-힣]", word):
        lang = "ko"
    elif re.search(r"[A-Za-z]", word):
        lang = "en"
    else:
        return None

    vectors = get_models()
    if word not in vectors[lang]:
        return None

    return vectors[lang][word]

def normalize(vector: np.ndarray) -> np.ndarray:
    norm = np.linalg.norm(vector)
    if norm == 0:
        return vector
    return vector / norm

def cosine_similarity(a: np.ndarray, b: np.ndarray) -> float:
    # The source vectors are float16; accumulate norms/dot products in float32.
    a = np.asarray(a, dtype=np.float32)
    b = np.asarray(b, dtype=np.float32)
    a_norm = np.linalg.norm(a)
    b_norm = np.linalg.norm(b)

    if a_norm == 0 or b_norm == 0:
        return 0.0

    return float(np.dot(a, b) / (a_norm * b_norm))


'''
#mini test

test_cases = [
    "최근 머신러닝과 AI 기술이 급격하게 발전하고 있습니다.",
    "computer공학 분야에서 신경망 알고리즘 연구가 활발합니다.",
    "오늘 점심에는 맛있는 제육볶음을 먹었습니다."
]

goal_text = "인공지능과 딥러닝 기술"
keywords = extractKeywords(goal_text)
print(f"추출된 목표 키워드: {keywords}")
print("-" * 50)

for case in test_cases:
    print(f" 본문: {case}")
    result = classifyLabel(keywords, case)
    print(f" 분류 결과: {result}")
    print("-" * 50)
'''
