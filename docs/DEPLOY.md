# Panduan Deploy ke Server 172.21.2.209

## Informasi Akun GitHub
- **Username**: mashudizaini
- **Email**: mashudi.zaini@yahoo.com
- **Repository**: `https://github.com/mashudizaini/ebs-backup-dashboard`

### Setup Repository di GitHub
1. Login ke GitHub dengan akun mashudizaini
2. Buat repository baru: `ebs-backup-dashboard`
3. Upload semua file project ke repository ini
4. Pastikan branch utama bernama `main` (bukan master)

**Untuk upload via Git:**
```bash
git init
git add .
git commit -m "Initial commit"
git branch -M main
git remote add origin https://github.com/mashudizaini/ebs-backup-dashboard.git
git push -u origin main
```

**Catatan:** File `.env` dan data SQLite sudah di `.gitignore`, tidak akan di-upload.

## Persiapan di Server Target

### 1. Install Docker & Docker Compose
SSH ke server 172.21.2.209, lalu jalankan:

```bash
# Install Docker
sudo apt update
sudo apt install -y docker.io docker-compose

# Atau install Docker CE versi terbaru
curl -fsSL https://get.docker.com | sh
sudo usermod -aG docker $USER
```

### 2. Clone Repository dari GitHub
```bash
# Pastikan direktori /opt ada
sudo mkdir -p /opt

# Clone project
git clone https://github.com/mashudizaini/ebs-backup-dashboard.git /opt/ebs-backup-dashboard
cd /opt/ebs-backup-dashboard
```

### 3. Setup Working Directory
```bash
# Buat folder data untuk SQLite (jika belum ada)
mkdir -p /opt/ebs-backup-dashboard/data
```

## Langkah Deploy

### 1. Generate Master Key di Server
```bash
docker compose run --rm backend python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
```

### 2. Setup .env
Copy output dari langkah 1, lalu:
```bash
cp .env.example .env
nano .env
```

Isi `.env`:
```env
MASTER_KEY=xxxxxxxx==   # ← paste hasil generate master key
BACKEND_PORT=28200
FRONTEND_PORT=28201
DATABASE_URL=sqlite:////app/data/ebs_backup.db
DEBUG=false
CORS_ORIGINS=http://172.21.2.209:28201,http://localhost:28201
```

### 3. Build & Start Container
```bash
docker compose build
docker compose up -d
```

### 4. Verifikasi Deployment
```bash
docker compose ps
# Pastikan kedua service UP

docker compose logs -f backend
docker compose logs -f frontend
```

## Konfigurasi Server Backup (IP: 172.21.2.209)

Buka browser ke `http://172.21.2.209:28201`

### Tambah Server Backup
1. Tab **Setup** → **Tambah Server**
2. Isi konfigurasi:
   - **Nama**: Server_209
   - **Role**: Sesuaikan (Database/App)
   - **Host**: IP server target backup
   - **Credential**: SSH key atau password

## Update Deployment (Git Pull)

Jika ada pembaruan kode:

```bash
git pull origin main
docker compose build --no-cache
docker compose up -d
```

## Backup Konfigurasi Penting

Backup file berikut secara berkala:

```bash
# Backup .env dan database
tar czf ebs-dashboard-backup-$(date +%Y%m%d).tgz .env data/
```

## Troubleshooting di Server

| Masalah | Solusi |
|---|---|
| Container tidak start | `docker compose logs backend` |
| Port bentrok | Ubah `BACKEND_PORT`/`FRONTEND_PORT` di `.env` |
| SSH connection fail | Cek firewall server target, test: `ssh user@server` |
| MASTER_KEY error | Pastikan `.env` berisi MASTER_KEY yang benar |

## Auto Deploy via GitHub Actions (Opsional)

Workflow sudah disiapkan di `.github/workflows/deploy.yml`. Untuk mengaktifkan:

### Setup Secrets di Repository
1. Buka repository di GitHub → Settings → Secrets and variables → Actions
2. Tambahkan secrets berikut:

| Secret Name | Value |
|---|---|
| `SERVER_USER` | User SSH di server 172.21.2.209 (misal: `root` atau `ubuntu`) |
| `SERVER_SSH_KEY` | Private SSH key untuk login ke server (tanpa passphrase) |

### Cara Kerja
- Setiap push ke branch `main` akan otomatis deploy ke server
- Atau trigger manual via GitHub Actions tab → "Run workflow"

## Production Hardening (Opsional)

Untuk lingkungan production, edit `docker-compose.yml`:

1. Ganti backend command di Dockerfile (hilangkan `--reload`)
2. Tambah reverse proxy nginx dengan TLS
3. Tambah basic auth atau JWT di backend
4. Pindah dari SQLite ke PostgreSQL