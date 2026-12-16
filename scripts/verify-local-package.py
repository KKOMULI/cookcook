"""Validate the local-only exhibition package, without contacting an external server."""
import json
from pathlib import Path
import subprocess
import sys
import zipfile

root = Path(__file__).resolve().parents[1]
output = root / "dist" / "verification" / "cookcook-extension.zip"
subprocess.run([sys.executable, str(root / "scripts/package-extension.py"), "--output", str(output)], check=True)
with zipfile.ZipFile(output) as archive:
    assert archive.testzip() is None
    manifest = json.loads(archive.read("manifest.json"))
    assert manifest["version"] == "0.7.3"
    assert "http://127.0.0.1:18000/*" in manifest["host_permissions"]
    shared = archive.read("shared.js").decode()
    assert 'export const API_BASE = "http://127.0.0.1:18000";' in shared
    assert "const monitor = Promise.resolve(null);" in shared
    privacy = archive.read("privacy.html").decode()
    assert "http://127.0.0.1:18000" in privacy and "Cloudflare" not in privacy
    session = archive.read("session.js").decode()
    for setting in ("FOCUS_INTERVAL_MS = 60000", "WARNING_INTERVAL_MS = 30000", "EXHIBITION_IDLE_SECONDS = 300"):
        assert setting in session
    assert "Start-Exhibition.cmd" in archive.read("INSTALL.txt").decode()
    for name in archive.namelist():
        if name.endswith(".js"):
            subprocess.run(["node", "--input-type=module", "--check"], input=archive.read(name), check=True)
for origin in ("https://api.github.com", "https://any.trycloudflare.com", "http://0.0.0.0:18000", "http://192.168.1.2:18000", "http://127.0.0.1:8000", "http://127.0.0.1:18000/path"):
    result = subprocess.run([sys.executable, str(root / "scripts/package-extension.py"), "--api-base", origin], capture_output=True)
    assert result.returncode != 0, origin
print("PASS: local-only API, explicit loopback permission, privacy, exhibition timings, all packaged JS syntax, six non-local/incorrect origins rejected")
