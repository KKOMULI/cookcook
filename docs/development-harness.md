# 개발 하네스

## 구성

```text
backend/
  pyproject.toml
  src/cookcook/
    __init__.py
    api.py          # HTTP 입력/출력과 검증
    classifier.py   # 규칙 기반 기준선, 향후 AI 분류기 경계
    schemas.py      # API 계약
extension/
  manifest.json    # MV3, 현재 탭을 사용자가 눌러 분석하는 권한
  popup.html/js    # 목표 확인 및 현재 페이지 분석
  popup.css
docs/
  methodology.md
```

## 요청 흐름

```text
Chrome extension
  -> page snapshot (URL without query, title, headings, bounded main text)
  -> POST /v1/classifications
  -> related | unrelated | uncertain + confidence + reason
  -> extension session timer and gentle intervention
```

확장 프로그램이 페이지 수집과 사용자 상호작용을 담당하고, 백엔드는 키워드 제안과 관련성 판정을 담당합니다. 화면 상태/타이머를 서버 판정과 분리해 브라우저에서 끊김 없이 유지할 수 있도록 합니다. MVP에서는 영구 저장소나 사용자 계정 없이 판정 API부터 시작합니다.

## 로컬 실행

Python 3.11 이상을 기준으로 합니다.

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -e .
python -m uvicorn cookcook.api:app --reload
```

API 문서는 `http://127.0.0.1:8000/docs`에서 볼 수 있습니다. 키워드 추출은 `POST /v1/goals/keywords`, 분류는 `POST /v1/classifications`, 생존 확인은 `GET /health`입니다.

Chrome에서 `chrome://extensions`를 열고 개발자 모드를 켠 뒤 **압축해제된 확장 프로그램을 로드**에서 저장소의 `extension` 폴더를 선택합니다. 백엔드를 실행한 상태에서 확장 아이콘을 누르고 목표와 키워드를 확인한 다음 현재 페이지 분석을 누르면 됩니다. 이 개발판은 `http://127.0.0.1:8000`만 호출합니다.

## 개발 경계

- `schemas.py`는 프론트엔드와 백엔드가 함께 지키는 API 계약입니다.
- `classifier.py`는 순수 분류 로직을 담고 HTTP 세부사항을 알지 않습니다.
- `api.py`는 요청 크기와 필드를 검증하고 분류기를 호출합니다.
- 외부 AI, DB, 인증은 필요성이 검증되기 전까지 추가하지 않습니다.
- 브라우저에서 넘어온 텍스트는 제한된 길이만 받고, 로그에 원문을 남기지 않습니다.
- 확장 프로그램은 `activeTab`을 사용해 사용자가 눌러 연 현재 탭만 읽습니다. 자동 모니터링은 아직 포함하지 않습니다.
