"""Run the exhibition API using only the runtime shipped beside this file."""
import argparse
import json
import os
from pathlib import Path
import platform
import socket
import struct
import subprocess
import sys
import threading
import time
import traceback
import urllib.request

for stream in (sys.stdout, sys.stderr):
    if stream is not None and hasattr(stream, "reconfigure"):
        stream.reconfigure(encoding="utf-8", errors="replace")
ROOT = Path(__file__).resolve().parent
BASE = "http://127.0.0.1:18000"
for name in ("OPENBLAS_NUM_THREADS", "OMP_NUM_THREADS", "MKL_NUM_THREADS"):
    os.environ[name] = "1"
os.environ["PYTHONDONTWRITEBYTECODE"] = "1"
os.environ["COOKCOOK_PACKAGE_PATH"] = str(ROOT / "dist/cookcook-extension.zip")

def open_when_ready():
    for _ in range(60):
        try:
            with urllib.request.urlopen(BASE + "/health", timeout=2) as response:
                if json.load(response).get("status") == "ok":
                    candidates = [Path(os.environ.get(key, "")) / "Google/Chrome/Application/chrome.exe" for key in ("ProgramFiles", "ProgramFiles(x86)", "LOCALAPPDATA")]
                    chrome = next((p for p in candidates if p.is_file()), None)
                    if chrome:
                        subprocess.Popen([str(chrome), "chrome://extensions/", BASE + "/"])
                    else:
                        print("Chrome을 열고 아래 체험 주소로 접속해주세요:", BASE + "/demo/study", flush=True)
                    return
        except Exception:
            pass
        time.sleep(1)

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--no-open", action="store_true")
    parser.add_argument("--check", action="store_true", help="Verify model and bundled runtime, then exit")
    args = parser.parse_args()
    if platform.system() != "Windows" or struct.calcsize("P") != 8:
        raise RuntimeError("이 패키지는 Windows 64비트 전용입니다.")
    if not (ROOT / "dist/extension/manifest.json").is_file():
        raise RuntimeError("ZIP 전체를 압축 해제한 다음 실행해주세요. dist/extension 폴더가 없습니다.")
    print("cookcook 과제전 체험 — Docker·Python 설치 없이 실행", flush=True)
    print("분석 모델을 준비하고 있습니다. 잠시 기다려주세요...", flush=True)
    from cookcook.api import app
    from cookcook.classifier import extractKeywords, classifyLabel
    keywords = extractKeywords("컴퓨터 구조 공부")
    if not keywords or classifyLabel(["컴퓨터"], "컴퓨터 구조와 운영체제를 공부합니다.") != "related":
        raise RuntimeError("분석 기능 확인에 실패했습니다.")
    if args.check:
        print("PASS: bundled Python, all imports, model files, keyword extraction and classification", flush=True)
        return 0
    with socket.socket() as probe:
        try:
            probe.bind(("127.0.0.1", 18000))
        except OSError:
            raise RuntimeError("18000번 포트를 사용 중입니다. 이미 열린 cookcook 창이 있는지 확인해주세요.") from None
    print("준비 완료! 처음 한 번 Chrome에서 개발자 모드로 아래 폴더를 불러와주세요:", flush=True)
    print(ROOT / "dist/extension", flush=True)
    print("체험 주소:", BASE + "/demo/study", flush=True)
    print("목표: 컴퓨터 구조 공부 / 주의 사이트: localhost", flush=True)
    print("이 창을 열어두고 체험하세요. 종료할 때는 Ctrl+C를 누르거나 이 창을 닫아주세요.", flush=True)
    if not args.no_open:
        threading.Thread(target=open_when_ready, daemon=True).start()
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=18000, loop="asyncio", http="h11")
    return 0

if __name__ == "__main__":
    try:
        raise SystemExit(main())
    except KeyboardInterrupt:
        pass
    except Exception as error:
        text = traceback.format_exc()
        try:
            (ROOT / "실행-오류.txt").write_text(text, encoding="utf-8")
        except OSError:
            pass
        print("실행하지 못했습니다:", error, flush=True)
        print("이 폴더의 실행-오류.txt 파일을 확인해주세요.", flush=True)
        raise SystemExit(1)
