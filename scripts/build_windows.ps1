$ErrorActionPreference = "Stop"
if ($env:OS -ne "Windows_NT") {
    throw "Build the Windows installer on Windows; cross-platform packaging is not supported."
}
$Root = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
Set-Location $Root

$PdfCount = @(Get-ChildItem -Path "backend\pdfs" -Filter "*.pdf" -File -Recurse).Count
if ($PdfCount -ne 40) {
    throw "Expected exactly 40 supplied PDF files under backend\pdfs; found $PdfCount. No build was produced."
}

& ".venv\Scripts\python.exe" "backend\ingest.py"
Push-Location "backend"
& "..\.venv\Scripts\pyinstaller.exe" --noconfirm --clean --onedir --name backend-service --collect-all chromadb --collect-all sentence_transformers --collect-all transformers --collect-all kernels --collect-all torch --add-data "pdfs;pdfs" --add-data "chroma_db;chroma_db" "main.py"
Pop-Location
Push-Location "desktop"
npm run package:win
Pop-Location
