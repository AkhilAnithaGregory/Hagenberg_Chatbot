# Hagenberg Campus IT Assistant

A cross-platform Electron desktop application that answers IT questions using a
local Qwen model and a searchable index of official FH Upper Austria, Campus
Hagenberg documents. The Python service uses FastAPI, LangChain, ChromaDB and
the `sentence-transformers/all-MiniLM-L6-v2` embedding model. No paid API or
user PDF upload is part of the application.

> The 40 supplied official PDFs are included in `backend/pdfs/`, together with
> a generated ChromaDB index. The index can be rebuilt from the PDFs with the
> ingestion command below.

## Architecture

```text
React + TypeScript (renderer)
       │ validated IPC via a sandboxed preload
Electron main process ───── localhost FastAPI (Python)
                                  ├── ChromaDB persistent vector index
                                  ├── all-MiniLM-L6-v2 embeddings
                                  └── Ollama /api/chat → configured local Qwen
```

- Electron keeps Node APIs out of the renderer (`contextIsolation`, sandbox,
  disabled node integration); the main process starts and communicates with
  the local backend.
- PDF ingestion extracts page-aware text, skips empty/unreadable files, chunks
  it, and persists embeddings. Re-launches open the existing index rather than
  re-ingesting the PDFs.
- Chat results include deduplicated PDF filenames and 1-based page numbers.
  Relevance values are intentionally omitted because the implementation does
  not present an uncalibrated similarity score as a probability.
- Chat history and the theme are stored in the user's local Electron storage.
- The packaged backend database is copied into the current user's writable
  application-data directory on first run. Application documents stay in the
  package.

## Included and separately installed

| Included in source / prepared package | Must be installed or supplied separately |
| --- | --- |
| Electron/React UI, Python API and RAG code, setup/build scripts | Ollama application and its Qwen model files |
| Python dependency manifest, Electron lockfile, and the 40 supplied campus IT PDFs | Python 3.11+ and Node.js/npm to run the project from source |
| Generated ChromaDB index | The embedding model weights are fetched from Hugging Face on first indexing/query unless already cached |
| Backend executable in a successfully prepared installer | — |

Ollama and Qwen are **not** bundled. The application is not claimed to be
offline or zero-setup. The first embedding-model download requires network
access unless the model is already cached. Setup scripts never download a
multi-gigabyte chat model without the user's action.

## Requirements

- Python 3.11 or newer. Python 3.11/3.12 is recommended if native machine
  learning dependencies do not yet publish wheels for a newer Python.
- Node.js 20+ and npm.
- Ollama installed and running on `http://127.0.0.1:11434` by default.
- The Qwen model configured by `OLLAMA_MODEL` installed locally.
- The 40 project-provided PDFs, placed recursively under `backend/pdfs/`.
- Windows builds must be made on Windows; macOS builds must be made on macOS.

The Python package manifest is `backend/requirements.txt`; the frontend
manifest is `desktop/package.json`. PyTorch, Transformers, and the embedding
stack make the packaged backend comparatively large.

## Install Ollama and a Qwen model

1. Install Ollama using the official installer at
   [ollama.com/download](https://ollama.com/download).
2. Start the Ollama application/service.
3. In a terminal, explicitly download the default model:

   **Windows PowerShell**

   ```powershell
   ollama pull qwen3:latest
   ollama list
   ```

   **macOS Terminal**

   ```bash
   ollama pull qwen3:latest
   ollama list
   ```

No model download is performed by either setup script. Check the installed
tag with `ollama list`; the application health panel reports if its configured
tag is absent.

### Configuration

Defaults:

```dotenv
OLLAMA_HOST=http://127.0.0.1:11434
OLLAMA_MODEL=qwen3:latest
EMBEDDING_MODEL=sentence-transformers/all-MiniLM-L6-v2
CHUNK_SIZE=800
CHUNK_OVERLAP=150
RETRIEVAL_K=4
OLLAMA_TIMEOUT_SECONDS=120
```

In development, copy `.env.example` to `backend/.env` and adjust values. For
the packaged app, put the same `KEY=value` lines in:

- Windows: `%APPDATA%\Hagenberg Campus IT Assistant\backend-data\.env`
- macOS: `~/Library/Application Support/Hagenberg Campus IT Assistant/backend-data/.env`

Alternatively, environment variables take precedence over values in the file.
Restart the application after changing configuration. `PDF_DIR` and
`CHROMA_DIR` can also be overridden for development and administration. Keep
the Ollama host on loopback unless there is a specific trusted local-network
deployment reason.

## Run from the shared project ZIP

The source ZIP contains the application source, the 40 PDFs, the generated
document index, and these instructions. It intentionally does not contain
Python virtual environments, `node_modules`, or cached build output. Install
the prerequisites below on the computer that will run it. Do not send
`.venv/`, `node_modules/`, `backend/build/`, `backend/dist/`,
`desktop/dist/`, or `desktop/release/` inside the source ZIP: they are
machine/platform-specific, can be regenerated, and make the archive much
larger.

The setup script installs Python and frontend packages; it does not install
Ollama or download a Qwen chat model. Install and start Ollama, then run
`ollama pull qwen3:latest` if that tag is not already listed by `ollama list`.
Allow internet access on first use if the sentence-transformers embedding
model is not already cached.

### Windows

1. Install Python 3.11+ and Node.js 20+ (including npm).
2. Install and start [Ollama](https://ollama.com/download).
3. Extract the ZIP, open **PowerShell** in the extracted project folder, and
   run:

   ```powershell
   Set-ExecutionPolicy -Scope Process Bypass
   .\scripts\setup_windows.ps1
   ollama list
   ollama pull qwen3:latest
   ```

   `ollama pull` is only needed if the model is missing; it downloads several
   gigabytes.
4. Start the frontend in development mode:

   ```powershell
   Set-Location desktop
   npm run dev
   ```

   Electron automatically starts the Python backend from the project's
   `.venv`. Keep the terminal open while using the app.

### macOS

1. Install Python 3.11+, Node.js 20+, and npm.
2. Install and start [Ollama](https://ollama.com/download).
3. Extract the ZIP, open **Terminal** in the extracted project folder, and
   run:

   ```bash
   ./scripts/setup_macos.sh
   ollama list
   ollama pull qwen3:latest
   ```

   `ollama pull` is only needed if the model is missing; it downloads several
   gigabytes.
4. Start the frontend in development mode:

   ```bash
   cd desktop
   npm run dev
   ```

   Electron automatically starts the Python backend from the project's
   `.venv`. Keep the terminal open while using the app.

### Start the backend and frontend in separate terminals

Normally `npm run dev` starts Electron, and Electron starts the backend
automatically. If you prefer separate terminals, first start the backend from
the extracted project folder:

**Windows PowerShell**

```powershell
Set-Location backend
..\.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8765
```

**macOS Terminal**

```bash
cd backend
../.venv/bin/python -m uvicorn main:app --host 127.0.0.1 --port 8765
```

Then, in a second terminal, start the frontend:

```text
cd desktop
npm run dev
```

Use the equivalent directory-change command for your terminal (`Set-Location`
in PowerShell, `cd` in macOS Terminal). The Electron frontend detects and uses
the already-running local backend. The backend status endpoint is
`http://127.0.0.1:8765/health`.

The ZIP is a **source/development bundle**, not a one-click installer for
end-users. The built macOS `.dmg` is a separate platform-specific artifact.
Windows installers must be built and tested on Windows; see [Build installers](#build-installers).

## Setup for development

The ZIP already includes the 40 PDFs and generated index. Follow the
platform-specific setup in [Run from the shared project ZIP](#run-from-the-shared-project-zip).
If you change the PDFs, rebuild the index from the project root:

```powershell
.\.venv\Scripts\python.exe backend\ingest.py
```

```bash
.venv/bin/python backend/ingest.py
```

## PDF ingestion and database

Copy the actual project PDFs, preserving any desired subdirectory structure:

```text
backend/pdfs/
  account/
  network/
  ...
```

There must be exactly 40 PDFs for a distributable installer. Ingestion itself
also works recursively with any non-empty collection and reports files that
are empty or cannot be parsed. It does not replace the database if no readable
PDF text is found.

Run ingestion from the project root:

```powershell
# Windows
.\.venv\Scripts\python.exe backend\ingest.py
```

```bash
# macOS
.venv/bin/python backend/ingest.py
```

The index is saved in `backend/chroma_db/` during development. Building indexes
uses the configured embedding model and may download its weights the first
time. It does not download the Qwen model. Re-run ingestion when the PDFs or
ingestion settings change. A successful response from `GET /health` reports
the stored chunk count.

## Tests

Tests use synthetic in-memory documents for isolated pipeline/API checks; they
do not assert invented campus policies or answers. An answer to the sample
question, “How can I connect to the campus Wi-Fi?”, was also exercised against
the supplied PDFs and its cited Wi-Fi pages were checked directly. Generated
answer wording may vary with the installed Qwen model.

```powershell
# Windows
Set-Location backend
..\.venv\Scripts\python.exe -m pytest tests -q
```

```bash
# macOS
cd backend
../.venv/bin/python -m pytest tests -q
```

Frontend type-check and production renderer build:

```bash
cd desktop
npm run build
```

## Build installers

Build scripts require exactly 40 PDFs, ingest them, package the Python backend
and generated ChromaDB database, and then invoke electron-builder. They fail
early when documents are missing. Run each build on its target operating
system.

**Windows installer (.exe), in Windows PowerShell:**

```powershell
.\scripts\build_windows.ps1
```

Output: `desktop\release\`.

**macOS disk image (.dmg), in macOS Terminal:**

```bash
./scripts/build_macos.sh
```

Output: `desktop/release/`. A Mac build has not been validated on Windows and
vice versa. Test the resulting artifact on the target OS before distribution.

For distribution outside a controlled environment, sign the Windows installer
with an appropriate code-signing certificate. Sign and notarize macOS
applications with a Developer ID certificate and Apple notarization credentials;
configure the applicable electron-builder signing environment before release.
No signing credentials are included here.

## Troubleshooting

- **Backend unavailable:** Open Settings / service status. For development,
  verify `.venv` and `backend/requirements.txt` were installed, then start the
  app again. Packaged startup errors are shown without stack traces.
- **Ollama not running:** Start the Ollama application/service, then refresh
  service status. Default host is `http://127.0.0.1:11434`.
- **Model missing:** Compare the configured `OLLAMA_MODEL` with `ollama list`.
  Download the selected tag explicitly using `ollama pull <tag>` and restart.
- **Document database not ready:** Supply the official PDFs and run
  `backend/ingest.py`. The application does not accept end-user PDF uploads.
- **PDF skipped:** Ingestion logs a warning identifying the file; check that
  it is a valid, readable PDF with extractable text.
- **Embedding download fails:** Ensure the indexer has network access to fetch
  Hugging Face model files, or pre-cache the exact embedding model before
  indexing.
- **Model takes too long:** Qwen performance depends on available RAM/VRAM.
  The local API timeout can be adjusted with `OLLAMA_TIMEOUT_SECONDS`.
- **Build fails on a new Python release:** Recreate `.venv` with a supported
  Python 3.11/3.12 installation and reinstall requirements; native ML wheel
  support can lag behind new Python releases.

## Known limitations

- The supplied 40 PDFs and a generated ChromaDB index are not present in this
  workspace, so document-grounded answers and a complete installer cannot be
  produced or verified yet.
- Ollama, the selected Qwen model, and the sentence-transformers embedding
  weights are separate from the installer. Their storage and machine-resource
  requirements are substantial.
- PyInstaller/electron-builder output and macOS notarization have not been
  tested on their respective target operating systems in this workspace.
- Scanned/image-only PDFs need OCR before ingestion; the ingestion pipeline
  extracts embedded text and does not invent or OCR document content.
- The local API binds to loopback and has no user authentication. It is
  designed for a single-user desktop install, not public/network exposure.
