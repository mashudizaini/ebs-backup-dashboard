# =====================================================================
# Setup Helper untuk Windows - Jalankan SEKALI di awal
# =====================================================================
# Usage:
#   .\setup.ps1
# =====================================================================

Write-Host "=== EBS Backup Dashboard - Windows Setup Helper ===" -ForegroundColor Cyan
Write-Host ""

# Cek Docker
Write-Host "1. Cek Docker..." -ForegroundColor Yellow
try {
    docker ps | Out-Null
    Write-Host "   [OK] Docker is running" -ForegroundColor Green
} catch {
    Write-Host "   [FAIL] Docker is NOT running" -ForegroundColor Red
    Write-Host "   Buka Docker Desktop dulu, tunggu sampai icon di tray berwarna hijau stabil" -ForegroundColor Red
    exit 1
}

# Buat folder yang dibutuhkan
Write-Host ""
Write-Host "2. Buat folder data dan ssh..." -ForegroundColor Yellow
New-Item -ItemType Directory -Force -Path .\data | Out-Null
Write-Host "   [OK] .\data created" -ForegroundColor Green
New-Item -ItemType Directory -Force -Path .\ssh | Out-Null
Write-Host "   [OK] .\ssh created (copy private key ke sini, atau paste di UI Setup)" -ForegroundColor Green

# Copy .env kalau belum ada
Write-Host ""
Write-Host "3. Setup .env..." -ForegroundColor Yellow
if (Test-Path .\.env) {
    Write-Host "   [SKIP] .env sudah ada" -ForegroundColor Gray
} else {
    Copy-Item .\.env.example .\.env
    Write-Host "   [OK] .env created dari .env.example" -ForegroundColor Green
}

# Generate master key kalau belum
Write-Host ""
Write-Host "4. Cek MASTER_KEY di .env..." -ForegroundColor Yellow
$envContent = Get-Content .\.env -Raw
if ($envContent -match "MASTER_KEY=PASTE_") {
    Write-Host "   [TODO] MASTER_KEY belum di-set. Generating..." -ForegroundColor Yellow
    Write-Host "   Building backend image first (sekali saja, sekitar 2-3 menit)..." -ForegroundColor Yellow
    
    # Build backend dulu
    docker compose build backend
    
    if ($LASTEXITCODE -ne 0) {
        Write-Host "   [FAIL] Build backend gagal" -ForegroundColor Red
        exit 1
    }
    
    Write-Host "   Generating Fernet key..." -ForegroundColor Yellow
    $masterKey = docker compose run --rm --no-deps backend python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
    $masterKey = $masterKey.Trim()
    
    if ($masterKey) {
        # Replace di .env
        (Get-Content .\.env) -replace "MASTER_KEY=PASTE_FERNET_KEY_HERE_BEFORE_FIRST_RUN", "MASTER_KEY=$masterKey" | Set-Content .\.env
        Write-Host "   [OK] MASTER_KEY ter-set di .env" -ForegroundColor Green
        Write-Host "   Key: $($masterKey.Substring(0, 10))..." -ForegroundColor Gray
    } else {
        Write-Host "   [FAIL] Gagal generate master key" -ForegroundColor Red
        exit 1
    }
} else {
    Write-Host "   [OK] MASTER_KEY sudah ter-set" -ForegroundColor Green
}

# Start container
Write-Host ""
Write-Host "5. Start container..." -ForegroundColor Yellow
docker compose up -d

if ($LASTEXITCODE -eq 0) {
    Start-Sleep -Seconds 3
    Write-Host ""
    Write-Host "=== SETUP COMPLETE ===" -ForegroundColor Green
    Write-Host ""
    Write-Host "Dashboard:    http://localhost:28201" -ForegroundColor Cyan
    Write-Host "API Docs:     http://localhost:28200/docs" -ForegroundColor Cyan
    Write-Host "Health:       http://localhost:28200/api/v1/health" -ForegroundColor Cyan
    Write-Host ""
    Write-Host "Cek status:    docker compose ps" -ForegroundColor Gray
    Write-Host "Lihat log:     docker compose logs -f" -ForegroundColor Gray
    Write-Host "Stop:          docker compose down" -ForegroundColor Gray
} else {
    Write-Host "   [FAIL] docker compose up gagal" -ForegroundColor Red
    exit 1
}
