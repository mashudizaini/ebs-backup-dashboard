# Oracle EBS Backup & Recovery Dashboard

Dashboard standalone untuk Oracle EBS R12.2 backup operations. Backend Python FastAPI, frontend React + Vite + Tailwind, semuanya berjalan via Docker Compose.

## ⚡ Quick Start (5 menit)

```bash
# 1. Clone / extract project, lalu masuk folder
cd ebs-backup-dashboard

# 2. Copy template env
cp .env.example .env

# 3. Generate master key (sekali saja)
docker compose run --rm backend python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
# Copy hasilnya, paste ke .env di baris MASTER_KEY=

# 4. Start semua container
docker compose up -d

# 5. Buka browser:
#    Dashboard:    http://localhost:28201
#    API docs:     http://localhost:28200/docs
```

Stop dengan `docker compose down`. Lihat log dengan `docker compose logs -f`.

## 🔌 Port (non-standar untuk hindari bentrok)

| Service | Port |
|---|---|
| Frontend (Vite) | **28201** |
| Backend (FastAPI) | **28200** |

Kalau bentrok, ubah `BACKEND_PORT` & `FRONTEND_PORT` di `.env`.

## 📁 Struktur Project

```
ebs-backup-dashboard/
├── .env.example              ← copy ke .env, isi MASTER_KEY
├── docker-compose.yml        ← orkestrasi 2 service
├── .vscode/                  ← workspace settings, tasks, debug
├── backend/                  ← FastAPI + Python 3.12
│   ├── Dockerfile
│   ├── requirements.txt
│   └── app/
│       ├── main.py           ← entry point
│       ├── core/
│       │   ├── config.py     ← settings (pydantic)
│       │   └── vault.py      ← Fernet encryption
│       ├── models/
│       │   └── database.py   ← SQLAlchemy models
│       ├── services/
│       │   └── ssh_executor.py  ← Paramiko wrapper
│       ├── scripts_templates/
│       │   └── rman_templates.py   ← RMAN/tar scripts
│       └── api/
│           ├── overview.py
│           ├── servers.py
│           ├── backup.py
│           ├── jobs.py
│           └── schedules.py
├── frontend/                 ← React + Vite + Tailwind
│   ├── Dockerfile
│   ├── package.json
│   ├── vite.config.js        ← proxy /api → backend
│   ├── tailwind.config.js
│   ├── index.html
│   └── src/
│       ├── main.jsx
│       ├── App.jsx           ← shell utama
│       ├── styles/index.css
│       ├── lib/
│       │   ├── api.js        ← fetch wrapper
│       │   └── format.js     ← helpers
│       └── components/
│           ├── ui.jsx        ← shared UI
│           ├── TabOverview.jsx
│           ├── TabDiskSpace.jsx
│           ├── TabDatabaseBackup.jsx
│           ├── TabAppBackup.jsx
│           ├── TabSchedule.jsx
│           ├── TabReplication.jsx
│           ├── TabHistory.jsx
│           └── TabSetup.jsx
├── data/                     ← SQLite db (persistent volume)
├── docs/
│   ├── SETUP.md              ← step-by-step setup
│   ├── INTEGRATE.md          ← integrasi ke dashboard utama
│   └── ARCHITECTURE.md       ← penjelasan arsitektur
└── scripts/
    └── cleanup_backup_repo.sh ← cleanup repo lama
```

## 🎯 Fitur

### ✅ Sudah selesai
- **8 tab**: Overview, Disk Space, DB Backup, App Backup, Schedule, Replication, History, Setup
- **Backup engine**: RMAN online (full + incremental + archlog), cold backup (dengan shutdown EBS apps tier), app FS1/FS2 backup
- **Asynchronous execution**: Backup jalan via `nohup` di server — browser/SSH boleh putus, backup tetap lanjut
- **Live log streaming**: Tail log file di server real-time, polling tiap 3 detik
- **Credential vault**: Fernet symmetric encryption, master key di env var
- **Server inventory**: DB, App, Synology, MinIO dengan field-field spesifik per role
- **Test connection**: SSH verification dari UI
- **Double confirmation**: Cold backup wajib centang + ketik "SHUTDOWN"
- **Schedule CRUD**: Cron expression + preset, calculation next-run
- **RPO indicator**: Otomatis hitung dari archive log terakhir
- **Warning system**: Auto-alert kalau full backup >7 hari, app backup >30 hari, RPO terlalu lebar

### 🚧 Iterasi berikutnya (struktur sudah ada)
- APScheduler worker untuk auto-trigger scheduled jobs
- Replication engine (rsync + mc) yang fully automated
- Email/Telegram notifications
- Cleanup UI (saat ini pakai bash script terpisah di `scripts/`)

## 🛠️ Workflow Hari Pertama

1. **Generate master key** dan paste ke `.env`
2. `docker compose up -d`
3. Buka `http://localhost:28201` → tab **Setup**
4. Tambah server **DB_PROD** (role=db, host=IP DB server, SID=PROD)
5. Tambah credential SSH (pakai key, bukan password)
6. **Test Connection** → harus return hostname server
7. Tambah server **APP_PROD** (role=app, host=IP app server, FS=fs2)
8. **Trigger App Backup FS2** dulu — sebagai safety sebelum cleanup
9. **Trigger Archive Log Backup** — pakai sebagai baseline
10. **Trigger Online Full Backup** — Sabtu malam atau weekend

## 🔍 Troubleshooting

| Masalah | Solusi |
|---|---|
| "MASTER_KEY belum di-set" | Edit `.env`, generate key sesuai instruksi di README |
| Frontend tidak bisa hit API | Pastikan backend up: `docker compose logs backend` |
| Test connection fail | Cek SSH credential, atau test manual dari host: `ssh oracle@host` |
| Port 28200/28201 bentrok | Edit `.env`, ubah `BACKEND_PORT` dan `FRONTEND_PORT` |
| SSH key dari host tidak terbaca | Container mount `~/.ssh:/root/.ssh:ro`, atau paste key di UI Setup |

## 🔐 Security Catatan Penting

1. **MASTER_KEY** harus di env var, JANGAN commit ke git
2. **Backup `.env`** secara aman — kalau hilang, semua credential di DB tidak bisa di-decrypt
3. **No auth** sekarang — hanya pakai kalau jaringan internal/VPN
4. Untuk production: tambahkan reverse proxy (nginx) + basic auth atau JWT
5. SSH key di-mount read-only dari `~/.ssh` host — atau lebih aman paste di UI (tersimpan terenkripsi)

## 📚 Dokumentasi Lebih Lanjut

- [`docs/SETUP.md`](docs/SETUP.md) — Setup step-by-step lengkap
- [`docs/INTEGRATE.md`](docs/INTEGRATE.md) — Cara panggil dari dashboard utama
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — Penjelasan arsitektur & design decisions
