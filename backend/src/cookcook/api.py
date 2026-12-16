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
<p>확장 프로그램 설치 폴더: <b>dist/extension</b></p><p><a href="/download">확장 프로그램 ZIP 보관용 다운로드</a></p>
<ol><li>설치 폴더의 dist/extension 폴더를 준비합니다. 시작 스크립트가 자동으로 생성합니다.</li>
<li>데스크톱 Chrome에서 <code>chrome://extensions</code>를 엽니다.</li>
<li>개발자 모드를 켜고 <b>압축해제된 확장 프로그램을 로드합니다</b>를 누릅니다.</li>
<li><code>manifest.json</code>이 들어 있는 폴더를 선택합니다.</li>
<li>일반 웹페이지에서 Chrome 툴바의 cookcook 아이콘을 누릅니다.</li></ol>
<p>설치 후 목표를 <b>컴퓨터 구조 공부</b>, 주의 사이트를 <b>localhost</b>로 설정하면 아래 페이지로 체험할 수 있습니다.</p>
<p><a href="/demo/study">집중 체험 페이지 열기</a> · <a href="http://localhost:18000/demo/break">딴짓 체험 페이지 열기</a></p>
<p>집중 1분마다 파스타가 완성되고, 딴짓 30초 후 고양이 알림이 나타납니다.
5분간 키보드·마우스 입력이 없으면 첫 안내로 돌아갑니다.</p>
<p>목표와 활성 페이지 본문 일부는 같은 전시장 PC의 Docker 서버에서 분석합니다.
권한·데이터 사용 안내는 설치 시 확인할 수 있습니다.</p>
<p>Start-Exhibition.cmd로 서버를 시작한 다음 같은 PC에서 체험합니다. 모바일 Chrome 설치는 지원하지 않습니다.</p>
</main></html>"""


@app.get("/download")
def exhibition_download() -> FileResponse:
    configured = os.environ.get("COOKCOOK_PACKAGE_PATH")
    if not configured or not Path(configured).is_file():
        raise HTTPException(status_code=503, detail="체험 파일을 준비하고 있습니다. 잠시 후 다시 시도해주세요.")
    return FileResponse(configured, media_type="application/zip", filename="cookcook-extension.zip", headers={"Cache-Control": "no-store"})


@app.get("/demo/study", response_class=HTMLResponse)
def exhibition_study() -> str:
    return """<!doctype html><html lang="ko"><meta charset="utf-8"><title>컴퓨터 구조 공부</title>
<main style="max-width:700px;margin:48px auto;padding:24px;font-family:sans-serif;line-height:1.9">
<h1>컴퓨터 구조와 운영체제</h1><p>cookcook 아이콘을 누르고 목표를 '컴퓨터 구조 공부'로 입력해 체험을 시작하세요.</p>
<article><h2>컴퓨터의 기본 구성</h2><p>컴퓨터는 중앙처리장치, 메모리, 저장 장치와 입출력 장치로 구성됩니다.
중앙처리장치는 프로그램의 명령어를 해석하고 실행합니다. 메모리는 실행 중인 프로그램과 데이터를 보관합니다.
컴퓨터 구조를 이해하면 프로그램이 하드웨어에서 어떤 순서로 실행되는지 알 수 있습니다.</p>
<h2>프로그램과 메모리</h2><p>운영체제는 프로그램 실행에 필요한 자원을 관리합니다. 프로세스는 실행 중인 프로그램이며,
운영체제는 프로세스마다 메모리를 할당하고 작업 순서를 정합니다. 캐시는 자주 사용하는 데이터를 빠르게 가져오도록 돕습니다.
컴퓨터 구조와 운영체제를 함께 공부하면 CPU, 메모리, 프로세스의 관계를 이해할 수 있습니다.</p></article>
<p>1분 집중해 파스타를 만든 뒤 <a href="http://localhost:18000/demo/break">딴짓 체험 페이지</a>로 이동해보세요.
주의 사이트에 localhost를 등록하면 이 페이지 전환을 확실하게 체험할 수 있습니다.</p>
</main></html>"""


@app.get("/demo/break", response_class=HTMLResponse)
def exhibition_break() -> str:
    return """<!doctype html><html lang="ko"><meta charset="utf-8"><title>고양이 쉬는 시간</title>
<main style="max-width:700px;margin:48px auto;padding:24px;font-family:sans-serif;line-height:1.9">
<h1>고양이와 잠깐 쉬어가기</h1><article><h2>햇볕 아래 낮잠</h2><p>고양이가 따뜻한 창가에 누워 기지개를 켭니다.
장난감 공을 굴리다가 꼬리를 흔들며 포근한 담요 안으로 들어갑니다.</p>
<h2>오늘의 간식</h2><p>바삭한 간식과 맛있는 생선 요리를 준비했습니다. 귀여운 고양이 사진을 구경하며 시간을 보내보세요.</p></article>
<p>주의 사이트에 localhost를 등록했다면 30초 후 고양이 알림을 볼 수 있습니다.
<a href="http://127.0.0.1:18000/demo/study">집중 페이지로 돌아가기</a></p>
</main></html>"""
