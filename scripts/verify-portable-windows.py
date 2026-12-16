"""Exercise the shipped EXE and local API on Windows without Docker."""
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import time
import urllib.error
import urllib.request

sys.stdout.reconfigure(encoding="utf-8", errors="replace")
sys.stderr.reconfigure(encoding="utf-8", errors="replace")
ROOT = Path(__file__).resolve().parents[1]
STAGE = ROOT / "dist/cookcook-portable"
EXE = STAGE / "체험 시작.exe"
BASE = "http://127.0.0.1:18000"

def request(path, body=None):
    data = None if body is None else json.dumps(body).encode("utf-8")
    req = urllib.request.Request(BASE + path, data=data, headers={"Content-Type": "application/json"})
    return urllib.request.urlopen(req, timeout=30)

result = subprocess.run([str(EXE), "--check"], input="", capture_output=True, text=True, encoding="utf-8", timeout=180)
print(result.stdout, flush=True)
if result.returncode:
    raise RuntimeError(result.stderr + result.stdout)

for attempt in range(2):
    with socket.socket() as probe:
        probe.bind(("127.0.0.1", 18000))
    log_path = ROOT / ("dist/portable-run-" + str(attempt) + ".log")
    with log_path.open("w", encoding="utf-8") as log:
        process = subprocess.Popen([str(EXE), "--no-open"], stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT)
        try:
            for _ in range(90):
                if process.poll() is not None:
                    raise RuntimeError(log_path.read_text(encoding="utf-8"))
                try:
                    with request("/health") as r:
                        if json.load(r)["status"] == "ok":
                            break
                except (OSError, urllib.error.URLError):
                    time.sleep(1)
            else:
                raise RuntimeError("Server startup timeout")
            for path, expected in [("/", "dist/extension"), ("/demo/study", "컴퓨터 구조"), ("/demo/break", "localhost")]:
                with request(path) as r:
                    assert expected in r.read().decode("utf-8"), path
            with request("/download") as r:
                assert r.read() == (STAGE / "dist/cookcook-extension.zip").read_bytes()
            with request("/v1/goals/keywords", {"goal": "컴퓨터 구조 공부"}) as r:
                assert json.load(r)["keywords"]
            with request("/v1/classifications", {"confirmed_keywords": ["컴퓨터"], "main_text": "컴퓨터 구조와 운영체제를 공부합니다."}) as r:
                assert json.load(r)["label"] == "related"
            addresses = subprocess.check_output(["powershell.exe", "-NoProfile", "-Command", "(Get-NetTCPConnection -LocalPort 18000 -State Listen).LocalAddress"], text=True).split()
            assert addresses == ["127.0.0.1"], addresses
            print("PASS portable EXE server run", attempt + 1, flush=True)
        finally:
            # Only terminate the exact test process tree created above.
            if process.poll() is None:
                subprocess.run(["taskkill", "/PID", str(process.pid), "/T", "/F"], check=True)
            process.wait(timeout=30)
            for _ in range(30):
                with socket.socket() as probe:
                    try:
                        probe.bind(("127.0.0.1", 18000))
                        break
                    except OSError:
                        time.sleep(0.5)
            else:
                raise RuntimeError("Test server process did not release its port")
print("PASS portable Windows: EXE/model check, two real launches, keyword and classification API, local pages, ZIP download and loopback-only binding")
