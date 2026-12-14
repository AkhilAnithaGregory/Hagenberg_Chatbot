#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if ! command -v python3 >/dev/null 2>&1; then
  echo "Python 3.11 or newer is required. Install it from https://www.python.org/downloads/" >&2
  exit 1
fi

python3 -m venv .venv
.venv/bin/python -m pip install --upgrade pip
.venv/bin/python -c 'import sys; assert sys.version_info >= (3, 11), "Python 3.11 or newer is required"'
.venv/bin/python -m pip install -r backend/requirements.txt
(cd desktop && npm install)

if command -v ollama >/dev/null 2>&1; then
  echo "Ollama is installed. Installed models:"
  ollama list
  echo "No model has been downloaded by this setup script."
else
  echo "Ollama is not installed. Install it from https://ollama.com/download"
fi

echo "Setup complete. Add the official PDFs under backend/pdfs, then run scripts/build_macos.sh."
