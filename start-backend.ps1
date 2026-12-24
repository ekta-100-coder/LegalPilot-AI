Set-Location "$PSScriptRoot\backend"

if (-not (Test-Path ".venv\Scripts\python.exe")) {
    Write-Host "Backend virtual environment not found." -ForegroundColor Red
    exit 1
}

& ".\.venv\Scripts\python.exe" -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8001
