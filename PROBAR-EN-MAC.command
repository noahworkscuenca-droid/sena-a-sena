#!/bin/sh
cd "$(dirname "$0")"
if ! command -v python3 >/dev/null 2>&1; then
  echo "No encontré Python. Instalá Python desde https://www.python.org/downloads/ y volvé a abrir este archivo."
  read -r _
  exit 1
fi
echo "Abriendo la app. Para cerrarla, cerrá esta ventana."
(sleep 2; open http://localhost:8000 2>/dev/null || xdg-open http://localhost:8000 2>/dev/null) &
python3 -m http.server 8000
