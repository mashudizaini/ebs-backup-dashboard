# Setup Guide — Step by Step

Panduan lengkap dari nol sampai dashboard siap dipakai.

## Prerequisites

- **Docker Desktop** atau **Docker Engine + Docker Compose** (Linux)
- **VS Code** dengan extension recommended (akan auto-prompt saat buka project)
- Akses SSH ke server DB & App (siapkan key atau password)
- Browser modern (Chrome/Edge/Firefox)

## Langkah 1: Extract & Buka di VS Code

```bash
# Extract project
tar -xzf ebs-backup-dashboard.tar.gz
cd ebs-backup-dashboard

# Buka di VS Code
code .
```

VS Code akan menampilkan notifikasi "This workspace has extension recommendations". **Install All** untuk experience terbaik.

## Langkah 2: Generate Master Encryption Key

Master key digunakan untuk enkripsi semua credential. **Generate sekali**, simpan baik-baik.

### Cara A: Via VS Code Task (paling gampang)
1. `Ctrl+Shift+P` → "Tasks: Run Task" → **"Generate Master Key"**
2. Terminal akan tampilkan: `MASTER_KEY=xxxxxxxx==`
3. Copy seluruh baris

### Cara B: Via terminal manual
```bash
docker compose run --rm backend python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
```

## Langkah 3: Konfigurasi .env

```bash
cp .env.example .env
```

Edit `.env`:
- Paste master key ke baris `MASTER_KEY=...`
- (Optional) Ubah `BACKEND_PORT` / `FRONTEND_PORT` kalau bentrok
- (Optional) Sesuaikan path Oracle default

⚠️ **JANGAN commit `.env` ke git**. Sudah ada di `.gitignore`.

## Langkah 4: Start Container

### Via VS Code Task
- `Ctrl+Shift+P` → "Tasks: Run Build Task" (default = "Docker: Up")

### Via terminal
```bash
docker compose up -d
```

Pertama kali akan build image (~2 menit). Setelah running:

```bash
docker compose ps
# Harus terlihat:
#   ebs-backup-backend     Up   0.0.0.0:28200->28200/tcp
#   ebs-backup-frontend    Up   0.0.0.0:28201->28201/tcp
```

## Langkah 5: Buka Dashboard

- **Frontend**: http://localhost:28201
- **Backend API docs (Swagger)**: http://localhost:28200/docs
- **Backend health**: http://localhost:28200/api/v1/health

## Langkah 6: Konfigurasi Server Pertama

Di dashboard, klik tab **Setup** → **Tambah Server**.

### Setup DB Server
| Field | Value |
|---|---|
| Nama | `DB_PROD` |
| Role | `Database (Oracle)` |
| Host / IP | IP server DB Anda |
| Port | `22` |
| Oracle SID | `PROD` |
| ORACLE_HOME | `/u01/app/oracle/product/12.1.0/dbhome_1` |

**Credentials:**
| Field | Value |
|---|---|
| Tipe | `SSH Private Key` (recommended) |
| Username | `oraprod` atau `oracle` |
| Private Key | Paste isi `~/.ssh/id_rsa` Anda |

Klik **Simpan** → **Test Connection** → harus return hostname server.

### Setup App Server
| Field | Value |
|---|---|
| Nama | `APP_PROD` |
| Role | `Application (EBS)` |
| APPS_BASE | `/u01/install/PROD` |
| Active FS | `fs2` |

## Langkah 7: Backup Pertama

Saya **sangat** rekomendasikan urutan ini:

1. **Tab DB Backup** → mode **Archive Log** → Trigger
   - Cepat (~1 menit), test bahwa SSH + RMAN bekerja
2. **Tab App Backup** → FS2 → Trigger
   - Penting! App backup terakhir Anda sudah Januari 2023
3. **Tab DB Backup** → mode **Online (Hot)** → Trigger
   - Full backup baseline baru, weekend recommended

Cek progress di **Tab History** — pilih job → lihat live log streaming.

## Verify Hasil

SSH ke DB server, cek folder hasil backup:

```bash
ssh oracle@DB_SERVER
ls -la /backup/staging/database/full/
ls -la /backup/staging/database/archivelog/
ls -la /backup/staging/application/fs2/
```

Setiap folder backup harus berisi:
- `*.bkp` files (untuk RMAN) atau `*.tgz` (untuk app)
- `manifest.json` (dibaca oleh dashboard untuk update status)
- `rman_session.log` (untuk RMAN backup)

## Stop / Restart

```bash
docker compose down              # stop & remove container (data tetap di ./data)
docker compose down -v           # stop & hapus volume juga (HATI-HATI!)
docker compose restart backend   # restart backend saja
docker compose logs -f backend   # tail log
```

## Update Code (Hot Reload)

Source code di-mount sebagai volume, jadi **otomatis hot-reload**:

- Edit file Python di `backend/app/...` → backend restart otomatis (uvicorn --reload)
- Edit file React di `frontend/src/...` → browser refresh otomatis (Vite HMR)

Tidak perlu rebuild container untuk perubahan code biasa.

## Update Dependencies

Kalau Anda tambah dependency di `requirements.txt` atau `package.json`:

```bash
docker compose build --no-cache
docker compose up -d
```

## Backup .env & Data

**File yang HARUS Anda backup di tempat aman:**
- `.env` — kalau hilang, semua credential di DB tidak bisa di-decrypt
- `data/ebs_backup.db` — metadata server, credential, history backup

```bash
# Backup contoh
tar czf ebs-dashboard-config-$(date +%Y%m%d).tgz .env data/
```

## Troubleshooting

### Backend tidak start, log: "MASTER_KEY belum di-set"
Edit `.env`, isi `MASTER_KEY=` dengan key yang di-generate sebelumnya.

### Frontend tampil tapi data kosong / API error
Cek backend running: `docker compose ps backend`. Cek log: `docker compose logs backend`.

### Test Connection: "No route to host"
Container backend ada di network terpisah. Solusi:
- Pastikan DB server bisa di-reach dari host Anda (firewall, VPN)
- Atau setup `extra_hosts` di docker-compose.yml kalau pakai hostname

### Test Connection: "Authentication failed"
- Pastikan username benar (biasanya `oracle` atau `oraprod`)
- Kalau pakai key, pastikan paste **full PEM** dengan header `-----BEGIN ...`
- Kalau pakai key dengan passphrase, isi field "Key Passphrase"

### Port 28200 / 28201 sudah dipakai
Edit `.env`, ubah ke port lain (misal 29200/29201).

## Production Hardening (kalau nanti deploy)

1. Build production image: `npm run build` di frontend, serve dengan nginx
2. Backend: ganti `--reload` ke `gunicorn -k uvicorn.workers.UvicornWorker`
3. Tambah nginx reverse proxy dengan TLS
4. Tambah basic auth atau JWT di backend
5. Pindah dari SQLite ke PostgreSQL
6. Set `DEBUG=false` di `.env`
