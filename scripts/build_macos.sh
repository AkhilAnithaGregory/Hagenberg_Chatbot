#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if [[ "$(uname -s)" != "Darwin" ]]; then
  echo "Build the macOS application on macOS; cross-platform packaging is not supported." >&2
  exit 1
fi

PDF_COUNT="$(find backend/pdfs -type f -iname '*.pdf' | wc -l | tr -d ' ')"
if [[ "$PDF_COUNT" != "40" ]]; then
  echo "Expected exactly 40 supplied PDF files under backend/pdfs; found $PDF_COUNT. No build was produced." >&2
  exit 1
fi

.venv/bin/python backend/ingest.py
(cd backend && ../.venv/bin/pyinstaller --noconfirm --clean --onedir --name backend-service --collect-all chromadb --collect-all sentence_transformers --collect-all transformers --collect-all kernels --collect-all torch --add-data "pdfs:pdfs" --add-data "chroma_db:chroma_db" main.py)
(cd desktop && npm run package:mac)
