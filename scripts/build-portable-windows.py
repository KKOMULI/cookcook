"""Build a Windows x64 distribution with app-local CPython and dependencies."""
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import urllib.request
import zipfile

ROOT = Path(__file__).resolve().parents[1]
DIST = ROOT / "dist"
STAGE = DIST / "cookcook-portable"
CACHE = DIST / "portable-build"
PYTHON_VERSION = "3.13.17"
PYTHON_SHA256 = "9e35319bffedab8b36ad44d8f377cb4f1733bcec257a0b6d04d94f01486ddb38"
REQUIREMENTS = ["fastapi==0.168.1", "uvicorn==0.58.0", "kiwipiepy==0.24.0", "gensim==4.4.0", "numpy==2.5.5", "scipy==1.18.1"]

def run(*args):
    subprocess.run([str(a) for a in args], cwd=ROOT, check=True)

def main():
    if sys.platform != "win32":
        raise RuntimeError("Build on Windows x64")
    runtime = STAGE / "runtime"
    runtime.mkdir(parents=True, exist_ok=True)
    CACHE.mkdir(parents=True, exist_ok=True)
    archive = CACHE / ("python-" + PYTHON_VERSION + "-embed-amd64.zip")
    if not archive.exists():
        urllib.request.urlretrieve("https://www.python.org/ftp/python/" + PYTHON_VERSION + "/" + archive.name, archive)
    if hashlib.sha256(archive.read_bytes()).hexdigest() != PYTHON_SHA256:
        raise RuntimeError("Python download checksum mismatch")
    with zipfile.ZipFile(archive) as z:
        z.extractall(runtime)
    (runtime / "python313._pth").write_text("python313.zip\n.\nLib/site-packages\n..\n../backend/src\nimport site\n", encoding="utf-8")
    wheels = CACHE / "wheels"
    run(sys.executable, "-m", "pip", "wheel", "--no-deps", "--wheel-dir", wheels, "kiwipiepy_model==0.24.0")
    run(sys.executable, "-m", "pip", "install", "--upgrade", "--target", runtime / "Lib/site-packages", "--platform", "win_amd64", "--python-version", "3.13", "--implementation", "cp", "--abi", "cp313", "--only-binary=:all:", "--find-links", wheels, "--report", CACHE / "dependencies.json", *REQUIREMENTS)
    # App-local Microsoft C++ runtime dependencies for the bundled native wheels.
    system = Path(os.environ["SystemRoot"]) / "System32"
    for name in ("msvcp140.dll", "msvcp140_1.dll", "msvcp140_2.dll", "msvcp140_atomic_wait.dll", "msvcp140_codecvt_ids.dll", "vcruntime140.dll", "vcruntime140_1.dll", "concrt140.dll", "vcomp140.dll"):
        if (system / name).is_file():
            shutil.copy2(system / name, runtime / name)
    shutil.copytree(ROOT / "backend/src", STAGE / "backend/src", dirs_exist_ok=True, ignore=shutil.ignore_patterns("__pycache__", "*.pyc"))
    shutil.copytree(ROOT / "backend/vectors", STAGE / "backend/vectors", dirs_exist_ok=True)
    run(sys.executable, ROOT / "scripts/package-extension.py")
    shutil.copy2(DIST / "cookcook-extension.zip", STAGE / "cookcook-extension.zip")
    (STAGE / "dist").mkdir(exist_ok=True)
    shutil.copy2(DIST / "cookcook-extension.zip", STAGE / "dist/cookcook-extension.zip")
    with zipfile.ZipFile(DIST / "cookcook-extension.zip") as z:
        z.extractall(STAGE / "dist/extension")
    shutil.copy2(ROOT / "portable/run_exhibition.py", STAGE / "run_exhibition.py")
    shutil.copy2(ROOT / "portable/사용안내.txt", STAGE / "사용안내.txt")
    compiler = system.parent / "Microsoft.NET/Framework64/v4.0.30319/csc.exe"
    if not compiler.is_file():
        raise RuntimeError("Windows .NET Framework C# compiler not found")
    run(compiler, "/nologo", "/target:exe", "/platform:anycpu", "/codepage:65001", "/out:" + str(STAGE / "체험 시작.exe"), ROOT / "portable/Launcher.cs")
    report = json.loads((CACHE / "dependencies.json").read_text(encoding="utf-8"))
    info = {"platform": "Windows x64", "python": PYTHON_VERSION, "python_archive_sha256": PYTHON_SHA256, "packages": {item["metadata"]["name"]: item["metadata"]["version"] for item in report["install"]}}
    (STAGE / "build-info.json").write_text(json.dumps(info, ensure_ascii=False, indent=2), encoding="utf-8")
    print("Built", STAGE, flush=True)

if __name__ == "__main__":
    main()
