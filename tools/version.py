"""
Marca una versión nueva en todos los archivos para que los navegadores (y la app
instalada en el teléfono) no sigan usando copias viejas guardadas en caché.

    python tools/version.py            # usa la fecha y hora actual
    python tools/version.py 2026.11.03 # o una versión a mano
"""
import re
import sys
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
v = sys.argv[1] if len(sys.argv) > 1 else datetime.now().strftime("%Y.%m.%d-%H%M")

for f in ROOT.glob("*.js"):
    s = f.read_text(encoding="utf-8")
    s2 = re.sub(r'(from\s+"\./[\w-]+\.js)(\?v=[^"]*)?"', rf'\1?v={v}"', s)
    if f.name == "config.js":
        s2 = re.sub(r'APP_VERSION: "[^"]*"', f'APP_VERSION: "{v}"', s2)
    if s2 != s:
        f.write_text(s2, encoding="utf-8")

html = ROOT / "index.html"
s = html.read_text(encoding="utf-8")
s = re.sub(r'(src="app\.js)(\?v=[^"]*)?"', rf'\1?v={v}"', s)
s = re.sub(r'(href="styles\.css)(\?v=[^"]*)?"', rf'\1?v={v}"', s)
html.write_text(s, encoding="utf-8")
print("Versión", v)
