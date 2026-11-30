<#
.SYNOPSIS
    Starts the My Space Cloud Drive demo locally (Spring Boot backend + React frontend)
    with pre-seeded demo accounts, Spaces, sample files, and a protected share link.
#>

$ErrorActionPreference = "Stop"

Write-Host ""
Write-Host "============================================" -ForegroundColor Cyan
Write-Host "   My Space - Local Demo Launcher (Windows) " -ForegroundColor Cyan
Write-Host "============================================" -ForegroundColor Cyan
Write-Host ""

# Check prerequisites
if (-not (Get-Command java -ErrorAction SilentlyContinue)) {
    Write-Host "[ERROR] Java 21+ is required. Install JDK 21+ or run 'docker compose up --build'." -ForegroundColor Red
    exit 1
}
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    Write-Host "[ERROR] Node.js 20+ is required. Install Node.js or run 'docker compose up --build'." -ForegroundColor Red
    exit 1
}

$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$backendDir = Join-Path $root "backend"
$frontendDir = Join-Path $root "frontend"

# Install frontend dependencies if needed
if (-not (Test-Path (Join-Path $frontendDir "node_modules"))) {
    Write-Host "Installing frontend dependencies..." -ForegroundColor Yellow
    Push-Location $frontendDir
    npm.cmd install
    Pop-Location
}

Write-Host "Starting Java Spring Boot backend (Demo Mode) on http://localhost:8080 ..." -ForegroundColor Green
$env:APP_DEMO_ENABLED = "true"
$backendProc = Start-Process -FilePath (Join-Path $backendDir "mvnw.cmd") `
    -ArgumentList "spring-boot:run", "-Dspring-boot.run.profiles=demo" `
    -WorkingDirectory $backendDir `
    -PassThru

Write-Host "Starting React frontend on http://localhost:5173 ..." -ForegroundColor Green
$frontendProc = Start-Process -FilePath "npm.cmd" `
    -ArgumentList "run", "dev" `
    -WorkingDirectory $frontendDir `
    -PassThru

Write-Host ""
Write-Host "My Space Demo is starting!" -ForegroundColor Cyan
Write-Host "  App URL      : http://localhost:5173" -ForegroundColor White
Write-Host "  Demo Owner   : alex@myspace.demo / demo1234" -ForegroundColor White
Write-Host "  Demo Teammate: sam@myspace.demo  / demo1234" -ForegroundColor White
Write-Host ""
Write-Host "Press Ctrl+C to stop both servers." -ForegroundColor Yellow

Start-Sleep -Seconds 5
try { Start-Process "http://localhost:5173" } catch {}

try {
    Wait-Process -Id $backendProc.Id, $frontendProc.Id
} finally {
    Write-Host "`nStopping My Space servers..." -ForegroundColor Yellow
    if ($backendProc -and -not $backendProc.HasExited) { Stop-Process -Id $backendProc.Id -Force -ErrorAction SilentlyContinue }
    if ($frontendProc -and -not $frontendProc.HasExited) { Stop-Process -Id $frontendProc.Id -Force -ErrorAction SilentlyContinue }
}
