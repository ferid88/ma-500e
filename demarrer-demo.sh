#!/bin/bash
# Lance la démo sur le Mac : bash demarrer-demo.sh  (aucune connexion à la voiture)
set -e
cd "$(dirname "$0")"
PY=$(command -v python3.13 || command -v python3.12 || command -v python3.11 || true)
[ -n "$PY" ] || { echo "Python 3.11+ requis : brew install python@3.12"; exit 1; }
[ -d .venv ] || "$PY" -m venv .venv
.venv/bin/pip install -q -r requirements.txt
(sleep 3; command -v open >/dev/null && open http://localhost:8000) &
DEMO=1 exec .venv/bin/python -m app.main
