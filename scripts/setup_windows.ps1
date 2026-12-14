$ErrorActionPreference = "Stop"
$Root = (Resolve-Path (Join-Path $PSScriptRoot "..")).Path
Set-Location $Root

if (-not (Get-Command py -ErrorAction SilentlyContinue) -and -not (Get-Command python -ErrorAction SilentlyContinue)) {
    throw "Python 3.11 or newer is required. Install it from https://www.python.org/downloads/"
}

if (-not (Test-Path ".venv")) {
    if (Get-Command py -ErrorAction SilentlyContinue) {
        py -3 -m venv .venv
    } else {
        python -m venv .venv
    }
}

& ".venv\Scripts\python.exe" -m pip install --upgrade pip
& ".venv\Scripts\python.exe" -c "import sys; assert sys.version_info >= (3, 11), 'Python 3.11 or newer is required'"
& ".venv\Scripts\python.exe" -m pip install -r "backend\requirements.txt"
Push-Location "desktop"
npm install
Pop-Location

if (Get-Command ollama -ErrorAction SilentlyContinue) {
    Write-Host "`nOllama is installed. Installed models:"
    ollama list
    Write-Host "No model has been downloaded by this setup script."
} else {
    Write-Warning "Ollama is not installed. Install it from https://ollama.com/download"
}
Write-Host "`nSetup complete. Add the official PDFs under backend\pdfs, then run scripts\build_windows.ps1."
