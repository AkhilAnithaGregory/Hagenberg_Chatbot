import os
import shutil
import sys
from dataclasses import dataclass
from pathlib import Path


def _application_root() -> Path:
    if getattr(sys, "frozen", False):
        return Path(getattr(sys, "_MEIPASS"))
    return Path(__file__).resolve().parent


def _resolve_path(value: str | Path, base: Path) -> Path:
    path = Path(value).expanduser()
    if not path.is_absolute():
        path = base / path
    return path.resolve()


def _default_data_dir(root: Path) -> Path:
    configured = os.getenv("HAGENBERG_DATA_DIR")
    if configured:
        data_dir = _resolve_path(configured, root)
    elif getattr(sys, "frozen", False):
        if sys.platform == "win32":
            base = Path(os.getenv("LOCALAPPDATA", Path.home() / "AppData" / "Local"))
        elif sys.platform == "darwin":
            base = Path.home() / "Library" / "Application Support"
        else:
            base = Path(os.getenv("XDG_DATA_HOME", Path.home() / ".local" / "share"))
        data_dir = base / "Hagenberg Campus IT Assistant"
    else:
        return Path(__file__).resolve().parent

    if getattr(sys, "frozen", False):
        bundled_database = _application_root() / "chroma_db"
        user_database = data_dir / "chroma_db"
        if bundled_database.is_dir() and not user_database.exists():
            data_dir.mkdir(parents=True, exist_ok=True)
            shutil.copytree(bundled_database, user_database)
    return data_dir.resolve()


@dataclass(frozen=True)
class Settings:
    app_root: Path
    pdf_dir: Path
    chroma_dir: Path
    ollama_host: str
    ollama_model: str
    embedding_model: str
    chunk_size: int
    chunk_overlap: int
    retrieval_k: int
    request_timeout: float


def load_settings() -> Settings:
    root = _application_root()
    data_dir = _default_data_dir(root)
    config_files = [
        Path(os.getenv("HAGENBERG_CONFIG_FILE", data_dir / ".env")).expanduser(),
        root / ".env",
    ]
    for config_file in config_files:
        if not config_file.is_file():
            continue
        for line in config_file.read_text(encoding="utf-8").splitlines():
            entry = line.strip()
            if not entry or entry.startswith("#") or "=" not in entry:
                continue
            key, value = entry.split("=", 1)
            key = key.strip()
            value = value.strip().strip("\"'")
            if key and key.replace("_", "").isalnum():
                os.environ.setdefault(key, value)
        break
    chunk_size = int(os.getenv("CHUNK_SIZE", "800"))
    chunk_overlap = int(os.getenv("CHUNK_OVERLAP", "150"))
    retrieval_k = int(os.getenv("RETRIEVAL_K", "4"))
    if chunk_size < 1:
        raise ValueError("CHUNK_SIZE must be greater than zero")
    if not 0 <= chunk_overlap < chunk_size:
        raise ValueError("CHUNK_OVERLAP must be between zero and CHUNK_SIZE")
    if retrieval_k < 1:
        raise ValueError("RETRIEVAL_K must be greater than zero")
    return Settings(
        app_root=root,
        pdf_dir=_resolve_path(os.getenv("PDF_DIR", str(root / "pdfs")), root),
        chroma_dir=_resolve_path(
            os.getenv("CHROMA_DIR", str(data_dir / "chroma_db")), root
        ),
        ollama_host=os.getenv("OLLAMA_HOST", "http://127.0.0.1:11434").rstrip("/"),
        ollama_model=os.getenv("OLLAMA_MODEL", "qwen3:latest"),
        embedding_model=os.getenv(
            "EMBEDDING_MODEL", "sentence-transformers/all-MiniLM-L6-v2"
        ),
        chunk_size=chunk_size,
        chunk_overlap=chunk_overlap,
        retrieval_k=retrieval_k,
        request_timeout=float(os.getenv("OLLAMA_TIMEOUT_SECONDS", "120")),
    )


settings = load_settings()
