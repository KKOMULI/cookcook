# 과제전 배포 준비

현재 개발 코드는 이 기기의 http://127.0.0.1:8000 분석 서버를 사용합니다.
관람객에게 배포할 때는 운영자가 HTTPS 분석 서버를 준비하고, 그 주소를 넣어 ZIP을 만듭니다.
이 변경만으로 서버가 공개되거나 Chrome 웹스토어에 등록되지는 않습니다.

## 1. 분석 서버 준비

프로젝트 루트에서:

```powershell
docker build -t cookcook-api ./backend
docker run --rm -p 127.0.0.1:8000:8000 --name cookcook-api cookcook-api
```

Docker 이미지에는 backend/vectors의 네 모델 파일이 포함됩니다.
Kiwi와 벡터 로딩으로 시작에 시간이 걸리며 메모리 사용량은 실제 배포 환경에서 확인해야 합니다.
HTTPS와 컨테이너 실행을 지원하는 호스팅에 이 이미지를 배포합니다.
호스팅의 빌드 컨텍스트는 backend, Dockerfile 경로는 Dockerfile입니다.
서버는 환경 변수 PORT(기본 8000)를 사용하고 /health를 준비 상태 확인에 사용합니다.
개발용 키워드 출력은 서버 로그에서 제거했습니다. 호스팅의 요청 본문 로그 수집도 끕니다.

공개 전 서버 주소의 /health 응답과 아래 두 요청을 확인합니다.
API 문서: 서버 주소 뒤에 /docs

- POST /v1/goals/keywords : {"goal":"컴퓨터 공부"} → keywords 배열
- POST /v1/classifications : {"confirmed_keywords":["컴퓨터"],"main_text":"컴퓨터 구조와 운영체제를 공부합니다."} → label이 related 또는 unrelated

목표와 페이지 본문 일부가 이 서버로 전송됩니다. 전시 안내에 운영자 연락처,
서버 운영 기간, 데이터 취급 방침을 실제 운영에 맞게 안내해주세요.
공개 서버는 외부에서도 호출할 수 있으므로 호스팅에서 요청량 제한과 사용량 상한을 설정합니다.

## 2. 배포 ZIP 생성

이 PR을 기본 브랜치 kkomuli에 반영하면 GitHub Actions의
**Package exhibition extension → Run workflow**에서 api_base에 실제 HTTPS 서버 주소를 넣습니다.
주소에는 /docs 같은 경로를 붙이지 않습니다.

실행이 성공하면 Artifacts에서 cookcook-exhibition을 다운로드합니다.
아티팩트 ZIP을 풀면 실제 배포 파일 cookcook-extension.zip과 SHA256 파일이 있습니다.
Artifacts는 준비 작업용이며 관람객에게 줄 영구 다운로드 링크로 사용하지 않습니다.

로컬에서는 Python 3.11 이상으로 다음 명령을 실행할 수도 있습니다.

```powershell
python scripts/package-extension.py --api-base https://YOUR-API-HOST
```

출력은 dist/cookcook-extension.zip입니다. 개발 소스는 수정하지 않습니다.
ZIP의 API 주소와 권한·데이터 안내를 함께 바꾸고 개발용 요청 모니터를 비활성화합니다.
유효한 HTTPS 주소 형식인지 확인하지만 실제 서버 연결은 별도로 확인해야 합니다.

## 3. 관람객 설치 확인

Windows 또는 macOS의 새 Chrome 프로필에서 실제 ZIP을 압축 해제합니다.
chrome://extensions → 개발자 모드 → 압축해제된 확장 프로그램을 로드합니다 →
manifest.json이 있는 폴더를 선택합니다.

일반 웹페이지에서 아이콘을 열고 목표 입력, 관련 주제 제안, 시간 측정,
탭 전환, 완료 기록까지 확인합니다. 서버를 잠시 끊었을 때 오류 안내도 확인합니다.
서버가 온라인이면 관람객은 Python이나 Docker를 설치할 필요가 없습니다.
모바일 Chrome 설치는 지원하지 않습니다.

## 4. 다운로드 링크 발행

GitHub Releases에서 새 릴리스를 만들고 검증한 커밋을 대상으로 버전 태그를 지정합니다.
cookcook-extension.zip과 SHA256 파일을 첨부한 뒤 발행합니다.
처음에는 초안으로 준비하고 실제 설치 확인 후 발행합니다.

발행 후 ZIP 파일 이름을 유지하면 과제전 QR에는 다음 주소를 쓸 수 있습니다.

https://github.com/KKOMULI/cookcook/releases/latest/download/cookcook-extension.zip

위 주소는 해당 파일을 첨부한 정식 릴리스 발행 후에만 동작합니다.
현재 준비 단계에서 이미 동작하는 다운로드 링크로 안내하지 않습니다.
QR 옆에는 ZIP 압축 해제 및 개발자 모드 설치 안내를 함께 제공합니다.
Chrome 웹스토어의 일반 설치 버튼을 원한다면 별도 등록과 심사가 필요합니다.

## 준비 상태

- 배포 ZIP 자동 생성, 설치 안내 동봉, 체크섬 생성: 코드 준비
- 서버 컨테이너와 /health: 코드 준비
- 실제 HTTPS 호스팅 주소: 아직 미정
- 실제 서버 구동·브라우저 설치 확인: 미실행
- 릴리스 및 QR용 다운로드 URL: 미발행

