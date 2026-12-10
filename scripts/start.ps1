param(
    [switch]$Setup,
    [ValidateRange(1024, 65535)]
    [int]$Port = 8000
)

$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
Push-Location -LiteralPath $projectRoot
try {
    $demoPython = Join-Path $projectRoot '.venv\Scripts\python.exe'
    if ($Setup) {
        if (-not (Test-Path -LiteralPath $demoPython)) {
            py -3.12 -m venv .venv
            if ($LASTEXITCODE -ne 0) { throw 'Could not create the Python 3.12 environment.' }
        }
        & $demoPython -m pip install -r backend/requirements.txt
        if ($LASTEXITCODE -ne 0) { throw 'Python dependency installation failed.' }
        npm.cmd ci --prefix frontend
        if ($LASTEXITCODE -ne 0) { throw 'Frontend dependency installation failed.' }
    }
    if (-not (Test-Path -LiteralPath $demoPython) -or -not (Test-Path -LiteralPath 'frontend/node_modules')) {
        throw 'Run .\scripts\start.ps1 -Setup to install the pinned dependencies.'
    }
    npm.cmd run build --prefix frontend
    if ($LASTEXITCODE -ne 0) { throw 'Frontend build failed.' }
    & $demoPython -m uvicorn app.main:app --app-dir backend --host 127.0.0.1 --port $Port
} finally {
    Pop-Location
}
