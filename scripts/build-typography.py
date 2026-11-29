"""Generate the extension font loader from the unchanged bundled WOFF."""
from pathlib import Path
import base64

root = Path(__file__).resolve().parents[1]
font = (root / "extension/assets/fonts/GangwonEduSaeeum.woff").read_bytes()
assert font[:4] == b"wOFF"
head = '// Gangwon Education Saeeum, Gangwon Office of Education / Heumm Design.\n// Loaded from bundled bytes without page-origin font requests.\n(() => {\n  if (globalThis.cookcookFontReady) return;\n  const encoded = "'
tail = '";\n  const bytes = Uint8Array.from(atob(encoded), character => character.charCodeAt(0));\n  const face = new FontFace("CookcookSaeum", bytes.buffer, {weight: "400", style: "normal", display: "swap"});\n  document.fonts.add(face);\n  globalThis.cookcookFontReady = face.load().catch(() => null);\n})();\n'
(root / "extension/typography.js").write_text(head + base64.b64encode(font).decode("ascii") + tail, encoding="utf-8")
