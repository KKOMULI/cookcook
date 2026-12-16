import os
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse, HTMLResponse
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


@app.get("/", response_class=HTMLResponse)
def exhibition_install() -> str:
    return """<!doctype html><html lang="ko"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>cookcook 과제전 체험</title><main style="max-width:640px;margin:64px auto;padding:24px;font-family:sans-serif;line-height:1.8">
<h1>cookcook 과제전 체험</h1><p>집중해서 파스타를 만들고 고양이와 함께 할 일을 마쳐보세요.</p>
<p><a href="/download">확장 프로그램 ZIP 다운로드</a></p>
<ol><li>컴퓨터에 ZIP을 다운로드하고 압축을 풉니다.</li>
<li>데스크톱 Chrome에서 <code>chrome://extensions</code>를 엽니다.</li>
<li>개발자 모드를 켜고 <b>압축해제된 확장 프로그램을 로드합니다</b>를 누릅니다.</li>
<li><code>manifest.json</code>이 들어 있는 폴더를 선택합니다.</li>
<li>일반 웹페이지에서 Chrome 툴바의 cookcook 아이콘을 누릅니다.</li></ol>
<p>집중 1분마다 파스타가 완성되고, 딴짓 30초 후 고양이 알림이 나타납니다.
5분간 키보드·마우스 입력이 없으면 첫 안내로 돌아갑니다.</p>
<p>목표와 활성 페이지 본문 일부는 전시장 PC에서 분석합니다. 연결은 Cloudflare 터널을 통해 전달됩니다.
권한·데이터 사용 안내는 설치 시 확인할 수 있습니다.</p>
<p>전시 서버가 운영되는 동안 체험할 수 있습니다. 모바일 Chrome 설치는 지원하지 않습니다.</p>
</main></html>"""


@app.get("/download")
def exhibition_download() -> FileResponse:
    configured = os.environ.get("COOKCOOK_PACKAGE_PATH")
    if not configured or not Path(configured).is_file():
        raise HTTPException(status_code=503, detail="체험 파일을 준비하고 있습니다. 잠시 후 다시 시도해주세요.")
    return FileResponse(configured, media_type="application/zip", filename="cookcook-extension.zip", headers={"Cache-Control": "no-store"})
