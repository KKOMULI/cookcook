"""Build an exhibition ZIP without changing development sources (Python stdlib only)."""
import argparse
import hashlib
import html
import ipaddress
import json
from pathlib import Path
from urllib.parse import urlsplit
import zipfile

ROOT = Path(__file__).resolve().parents[1]

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--api-base", required=True, help="Public HTTPS analysis server origin")
    parser.add_argument("--output", default="dist/cookcook-extension.zip")
    args = parser.parse_args()
    base = args.api_base.strip().rstrip("/")
    url = urlsplit(base)
    if (url.scheme != "https" or not url.hostname or url.username or url.password
            or url.path or url.query or url.fragment or url.port not in (None, 443)):
        parser.error("--api-base must be an HTTPS origin without credentials, path or port")
    host = url.hostname.lower()
    if host == "localhost" or "." not in host or host.endswith((".localhost", ".local", ".test", ".invalid", ".example")) or host in ("example.com", "example.org", "example.net"):
        parser.error("Use a real public analysis server hostname")
    try:
        address = ipaddress.ip_address(host)
    except ValueError:
        pass
    else:
        if not address.is_global:
            parser.error("Local/private IP addresses cannot be distributed to visitors")

    source = ROOT / "extension"
    files = {}
    for path in sorted(source.rglob("*")):
        if path.is_symlink():
            raise ValueError(f"Symlink is not allowed: {path}")
        if path.is_file() and not any(part.startswith(".") or part == "__pycache__" for part in path.relative_to(source).parts):
            files[path.relative_to(source).as_posix()] = path.read_bytes()
    manifest = json.loads(files["manifest.json"])
    if manifest.get("manifest_version") != 3:
        raise ValueError("Expected a Manifest V3 extension")
    manifest["name"] = "cookcook 과제전 체험판"
    manifest["host_permissions"] = [
        value for value in manifest["host_permissions"]
        if "127.0.0.1" not in value and "localhost" not in value
    ]
    # HTTP/HTTPS access is also needed to draw the UI on the user's active page.
    files["manifest.json"] = (json.dumps(manifest, ensure_ascii=False, indent=2) + "\n").encode()
    shared = files["shared.js"].decode()
    original = 'export const API_BASE = "http://127.0.0.1:8000";'
    if shared.count(original) != 1 or shared.count("const monitor = discoverMonitor();") != 1:
        raise ValueError("API or monitor configuration changed; review packaging script")
    shared = shared.replace(original, "export const API_BASE = " + json.dumps(base) + ";")
    shared = shared.replace("const monitor = discoverMonitor();", "const monitor = Promise.resolve(null);")
    shared = shared.replace("이 기기의 분석 서버에 연결할 수 없어요. 서버 실행 후 다시 시도해주세요.", "분석 서버에 연결할 수 없어요. 잠시 후 다시 시도해주세요.")
    files["shared.js"] = shared.encode()
    privacy = files["privacy.html"].decode()
    old = "이 기기의 개발용 서버 <code>http://127.0.0.1:8000</code>"
    if privacy.count(old) != 1:
        raise ValueError("Privacy notice changed; review packaging script")
    privacy = privacy.replace(old, "전시 체험용 분석 서버 <code>" + html.escape(base) + "</code>")
    if host.endswith(".trycloudflare.com"):
        privacy = privacy.replace("</main>", "<p>전시장 PC와의 연결은 Cloudflare 터널을 통해 전달됩니다.</p></main>")
    files["privacy.html"] = privacy.encode()
    files["INSTALL.txt"] = (
        "cookcook 전시 체험판\n\n"
        "1. ZIP 파일을 폴더에 압축 해제합니다.\n"
        "2. 데스크톱 Chrome에서 chrome://extensions 를 엽니다.\n"
        "3. 개발자 모드를 켜고 '압축해제된 확장 프로그램을 로드합니다'를 누릅니다.\n"
        "4. manifest.json이 있는 폴더를 선택합니다.\n"
        "5. 일반 웹페이지에서 Chrome 툴바의 cookcook 아이콘을 누릅니다.\n\n"
        "설치 시 권한·데이터 안내를 확인해주세요.\n"
        f"목표와 활성 페이지 본문 일부는 다음 서버에서 분석합니다: {base}\n"
        "분석 서버가 운영 중이어야 합니다. 관람객의 Docker 설치는 필요하지 않습니다.\n"
        "로컬 개발용 요청 모니터는 배포 파일에서 비활성화되어 있습니다.\n"
        "이 폴더를 삭제하거나 옮기면 확장 프로그램이 작동하지 않을 수 있습니다.\n"
        "제거: chrome://extensions 에서 cookcook의 삭제 버튼을 누릅니다.\n"
    ).encode()
    output = (ROOT / args.output).resolve()
    if not output.is_relative_to(ROOT / "dist"):
        parser.error("--output must be inside the repository dist directory")
    output.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(output, "w", zipfile.ZIP_DEFLATED) as archive:
        for name, data in sorted(files.items()):
            entry = zipfile.ZipInfo(name, date_time=(2026, 1, 1, 0, 0, 0))
            entry.compress_type = zipfile.ZIP_DEFLATED
            archive.writestr(entry, data)
    with zipfile.ZipFile(output) as archive:
        if archive.testzip() is not None:
            raise ValueError("ZIP integrity check failed")
        for required in ("manifest.json", "background.js", "shared.js", "privacy.html", "INSTALL.txt"):
            if required not in archive.namelist():
                raise ValueError(f"Missing file: {required}")
    checksum = hashlib.sha256(output.read_bytes()).hexdigest()
    output.with_suffix(".zip.sha256").write_text(f"{checksum}  {output.name}\n", encoding="utf-8")
    print(f"Created {output.name}: {len(files)} files, API {base}")
    print(f"SHA256 {checksum}")

if __name__ == "__main__":
    main()

