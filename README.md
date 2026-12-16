# cookcook

집중 시간을 파스타로 보여주고, 주의 사이트에서 보낸 시간을 기록하는 Chrome 확장 프로그램입니다.

## VS Code 터미널에서 요청·응답 확인

백엔드를 기존 방식으로 실행한 뒤, 프로젝트 루트의 VS Code PowerShell 터미널에서 실행합니다.

```powershell
node watch-requests.cjs
```

기존 Chrome의 `chrome://extensions`에서 cookcook의 새로고침 버튼을 누르고, 사용하던 웹페이지도 새로고침하세요. cookcook을 시작한 뒤 탭을 이동하면 터미널에 요청 ID, 한국 시각, 페이지 주소, 전송 키워드와 문자열 전체, 실제 JSON 응답, 관련 있음/없음, 응답 시간이 표시됩니다. 목표 키워드 요청도 표시되며 요청 취소·오류는 같은 ID로 연결됩니다. 서버의 판정 응답을 보여주며 화면 적용 여부와는 다를 수 있습니다(응답 직후 탭을 이동한 경우 등).

별도 브라우저를 열거나 npm 패키지를 설치할 필요가 없습니다(Node.js 필요). 확장 프로그램이 `127.0.0.1:18765`의 로컬 모니터 연결을 확인한 경우에만 기록을 전달합니다. 로그는 터미널에만 출력하며 파일에는 저장하지 않습니다. 모니터가 없거나 종료되어도 백엔드 분석은 계속 동작합니다. 종료는 터미널에서 `Ctrl+C`를 누르세요. 다음 실행부터는 모니터를 켜고 기존 Chrome에서 계속 사용하면 됩니다. 모니터를 켜기 전의 과거 요청은 표시하지 않습니다.

## 준비물

- Chrome 108 이상
- Docker Desktop
- 이 저장소

Python과 가상환경은 필요하지 않습니다. 백엔드는 Docker 컨테이너에서 실행합니다.

## 1. 백엔드 실행

Docker Desktop을 실행한 다음, `backend` 폴더가 있는 프로젝트 루트에서 PowerShell을 엽니다.

### 최초 한 번

패키지 다운로드 캐시용 Docker 볼륨을 만듭니다.

```powershell
docker volume create cookcook-pip-cache
```

### 서버 시작

```powershell
$backend = Join-Path (Get-Location).Path "backend"

docker run --rm -it `
  --name cookcook-backend `
  --publish 127.0.0.1:8000:8000 `
  --mount "type=bind,source=$backend,target=/workspace/backend,readonly" `
  --mount "type=volume,source=cookcook-pip-cache,target=/root/.cache/pip" `
  --env PYTHONDONTWRITEBYTECODE=1 `
  --workdir /workspace/backend `
  python:3.13 `
  sh -lc "python -m pip install 'fastapi>=0.115,<1' 'uvicorn[standard]>=0.30,<1' 'kiwipiepy==0.24.0' 'gensim>=4.4,<5' 'numpy>=2,<3' && PYTHONPATH=/workspace/backend/src python -m uvicorn cookcook.api:app --host 0.0.0.0 --port 8000"
```

처음 실행할 때는 이미지와 패키지를 내려받느라 시간이 걸릴 수 있습니다. 아래 로그가 표시되면 준비가 끝난 것입니다.

```text
Uvicorn running on http://0.0.0.0:8000
```

새 PowerShell에서 서버 상태를 확인할 수 있습니다.

```powershell
Invoke-RestMethod http://127.0.0.1:8000/health
```

응답의 `status`가 `ok`이면 정상입니다. API 문서는 `http://127.0.0.1:8000/docs`에서 볼 수 있습니다.

서버를 종료하려면 실행 중인 PowerShell에서 `Ctrl+C`를 누릅니다. 다음 실행부터는 볼륨 생성 없이 **서버 시작 명령만 다시 실행**하면 됩니다.

## 2. Chrome 확장 프로그램 설치

1. Chrome에서 `chrome://extensions`를 엽니다.
2. 오른쪽 위의 **개발자 모드**를 켭니다.
3. **압축해제된 확장 프로그램을 로드합니다**를 누릅니다.
4. 이 저장소의 `extension` 폴더를 선택합니다.
5. 일반 웹페이지를 열고 Chrome 툴바의 cookcook 아이콘을 누릅니다.

Chrome 내부 페이지와 Chrome 웹스토어처럼 확장 프로그램 접근이 제한된 페이지에서는 실행되지 않습니다.

## 평소 실행 방법

확장 프로그램 설치와 Docker 볼륨 생성은 다시 할 필요가 없습니다.

1. Docker Desktop을 실행합니다.
2. 프로젝트 루트에서 백엔드 서버 시작 명령을 실행합니다.
3. Chrome에서 cookcook 아이콘을 누릅니다.

## 코드를 수정한 뒤 확인하기

프런트엔드 코드를 수정했다면 다음 순서로 다시 불러옵니다.

1. `chrome://extensions`에서 cookcook의 새로고침 버튼을 누릅니다.
2. 테스트할 웹페이지도 새로고침합니다.

백엔드 코드를 수정한 경우에는 실행 중인 서버를 `Ctrl+C`로 종료한 뒤 다시 시작합니다.

## 문제 해결

### Docker 서버에 연결되지 않는 경우

Docker Desktop이 완전히 실행됐는지 확인합니다.

```powershell
docker version
```

`Server` 정보가 표시되지 않으면 Docker Engine이 아직 준비되지 않은 상태입니다.

### 8000번 포트를 이미 사용 중인 경우

기존 컨테이너를 확인합니다.

```powershell
docker ps --filter "name=cookcook-backend"
```

기존 서버를 다시 시작하려면 다음 명령으로 종료한 뒤 서버 시작 명령을 실행합니다.

```powershell
docker stop cookcook-backend
```

### 확장 프로그램에 서버 연결 오류가 표시되는 경우

1. `http://127.0.0.1:8000/health`가 열리는지 확인합니다.
2. `chrome://extensions`에서 cookcook을 새로고침합니다.
3. 현재 웹페이지도 새로고침합니다.

## 프로젝트 구성

```text
cookcook/
├─ extension/   Chrome 확장 프로그램
└─ backend/     FastAPI 분류 서버와 벡터 모델
```

목표와 기록은 Chrome의 `chrome.storage.local`에 저장됩니다. 백엔드는 키워드 추출과 페이지 관련성 분류만 담당하며 기록을 별도 데이터베이스에 저장하지 않습니다.

## 과제전 배포

전시장 PC에서 무료 서버를 시작·종료하고 관람객용 다운로드 링크를 만드는 절차는 [과제전 배포 안내](docs/exhibition-release.md)를 참고하세요.
