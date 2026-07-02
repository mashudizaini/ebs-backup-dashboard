# Architecture & Design Decisions

## High-Level Architecture

```
┌────────────────────────────────────────────────────────────────────┐
│                    BROWSER (Anda)                                  │
│  http://localhost:28201                                            │
└──────────────────────────┬─────────────────────────────────────────┘
                           │
                           │ HTTP (Vite dev server)
                           ▼
┌────────────────────────────────────────────────────────────────────┐
│  CONTAINER: ebs-backup-frontend (port 28201)                       │
│  • React 18 + Vite + Tailwind 3                                    │
│  • Vite proxy /api → backend:28200                                 │
└──────────────────────────┬─────────────────────────────────────────┘
                           │
                           │ /api/v1/* (proxied)
                           ▼
┌────────────────────────────────────────────────────────────────────┐
│  CONTAINER: ebs-backup-backend (port 28200)                        │
│  • FastAPI + SQLAlchemy + APScheduler                              │
│  • Paramiko untuk SSH                                              │
│  • Fernet untuk credential encryption                              │
│  • SQLite di /app/data/ebs_backup.db (mounted to host ./data)      │
└──────────────────────────┬─────────────────────────────────────────┘
                           │
                           │ SSH (port 22)
                           ▼
┌────────────────────────────────────────────────────────────────────┐
│  ORACLE DB SERVER (oraprod@host) + APP SERVER (applmgr@host)       │
│  • Backup eksekusi DI SINI lewat nohup                             │
│  • Hasil ditulis ke /backup/staging/...                            │
│  • Manifest.json untuk dashboard parse status                      │
└────────────────────────────────────────────────────────────────────┘
```

## Design Decisions (Why)

### 1. Backend = Orchestrator, bukan Executor

**Pilihan**: Dashboard tidak menjalankan RMAN/tar secara langsung. Sebaliknya:
1. Generate bash script
2. Upload ke `/tmp/ebs_backup_job_<id>.sh` di server via SFTP
3. Submit dengan `nohup bash script.sh > log 2>&1 & echo $!`
4. Simpan PID di database
5. Polling status via `kill -0 $PID` + tail log + parse `manifest.json`

**Alasan**:
- Backup besar bisa 1-3 jam. Kalau dashboard langsung run command, **putus jaringan = backup gagal**
- Browser user boleh close, backend boleh restart, **backup tetap jalan di server**
- Kalau dashboard crash, backup tetap selesai dan status bisa di-recover dari `manifest.json`

### 2. Asynchronous via Background Task

`fastapi.BackgroundTasks` dipakai untuk deploy script + submit. Endpoint return langsung dengan `job_id`, user lihat progress di tab History.

**Alasan**: HTTP request tidak boleh block long-running operation. Pattern ini standar untuk job system.

### 3. Manifest.json sebagai Final State

Setiap script backup tulis `manifest.json` di akhir dengan format:

```json
{
  "job_id": 123,
  "job_type": "online_full",
  "status": "success",
  "finished_at": "2026-05-16 14:30:00",
  "total_size_bytes": 128974848000,
  "file_count": 25
}
```

**Alasan**:
- Dashboard tidak perlu maintain WebSocket atau persistent connection
- Status bisa di-resync kapan saja dengan baca manifest
- Server log + manifest = single source of truth, dashboard cuma mirror

### 4. Fernet Encryption untuk Credentials

```
Plaintext password → vault.encrypt() → Fernet ciphertext → DB
DB → vault.decrypt() → Plaintext (in-memory only) → Paramiko SSH
```

**Alasan**:
- Symmetric encryption cocok untuk single-app
- Fernet = AES-128-CBC + HMAC, authenticated
- Master key di env var, JANGAN di DB atau code
- Kalau DB leak, attacker tidak bisa decrypt tanpa master key

**Trade-off**: Master key satu kunci untuk semua credential. Untuk skala besar, pakai HashiCorp Vault atau AWS KMS.

### 5. SQLite untuk Metadata

**Alasan**:
- Zero-setup, file-based, masuk volume Docker
- Cukup untuk ribuan job records
- Backup mudah (copy 1 file)

**Kapan ganti PostgreSQL**:
- Multi-instance backend (load balancer)
- Concurrent writes >10/detik
- Audit trail compliance yang strict

### 6. Vite Proxy untuk Dev

```
Browser → http://localhost:28201/api/v1/jobs
       ↓ (Vite proxy)
       → http://backend:28200/api/v1/jobs
```

**Alasan**:
- No CORS issue di dev
- Frontend code panggil `/api/v1/...` relative, sama untuk dev & prod
- Production: ganti proxy ke nginx, code frontend tidak perlu diubah

### 7. Single-File Component Split

Setiap tab = 1 file (`TabOverview.jsx`, `TabHistory.jsx`, dst). Shared UI di `components/ui.jsx`. API client di `lib/api.js`.

**Alasan**:
- Mudah edit per-tab
- Code splitting natural
- Mudah test in isolation

## Folder Convention: /backup di DB Server

```
/backup/
├── staging/                           ← LANDING ZONE (backup baru)
│   ├── database/
│   │   ├── full/PROD_YYYYMMDD_HHMMSS/
│   │   ├── incremental/PROD_LX_YYYYMMDD_HHMMSS/
│   │   ├── archivelog/YYYYMMDD/
│   │   ├── controlfile/YYYYMMDD/
│   │   └── cold/PROD_YYYYMMDD_HHMMSS/
│   ├── application/
│   │   ├── fs1/PROD_YYYYMMDD_HHMMSS/
│   │   ├── fs2/PROD_YYYYMMDD_HHMMSS/
│   │   └── config/PROD_YYYYMMDD_HHMMSS/
│   └── logs/YYYY/MM/
├── archive/                           ← AGING (sudah di-replicate ke offsite)
│   └── YYYY/MM/...
└── _trash/                            ← QUARANTINE (sebelum delete permanent)
    └── cleanup_YYYYMMDD/
```

## Operational Patterns

### Backup Frequency (recommended)
+--------------+------------------------+-------------------+-------------------+
| Type         | Frequency              | Retention staging | Retention offsite |
|--------------|------------------------|-------------------|-------------------|
| Archive log  | Per 1-4 jam            | 7 hari            | 90 hari           |
| Online full  | Mingguan (Sbt/Min)     | 2 baseline        | 12 bulan          |
| Online incr  | Harian (kecuali full)  | 14 hari           | 60 hari           |
| App FS       | Setiap perubahan patch | 2 backup terakhir | 6 bulan           |
| Cold         | Kuartalan / annual     | 1 last            | 2 tahun           |
+--------------+------------------------+-------------------+-------------------+

### 3-2-1 Compliance

- **3 copies**: Original di DB + Staging + Synology + MinIO = 4 copies (lebih dari 3 ✓)
- **2 media**: DB disk + NAS + Object Storage = 3 media (✓)
- **1 offsite**: MinIO bisa di lokasi terpisah / cloud (✓)

### Disaster Recovery Scenarios

**Scenario 1: Data corruption pada 1 tablespace**
→ RMAN restore tablespace + recover dari archive log = downtime ~30 menit

**Scenario 2: DB server crash total**
→ Restore di server baru:
1. Install Oracle binaries
2. Mount /backup dari Synology
3. `rman target /` → restore controlfile → restore database → recover
→ RTO 2-4 jam, RPO sesuai archive log terakhir (target <1 jam)

**Scenario 3: Datacenter loss**
→ Pull dari MinIO offsite, sama seperti scenario 2 + transfer time
→ RTO 8-12 jam

## Future Enhancements (Roadmap)

1. **APScheduler worker** — auto-trigger scheduled jobs (saat ini schedule disimpan, eksekusi manual)
2. **Replication engine** — automated rsync + mc mirror dengan retry
3. **Notifications** — email/Telegram saat backup fail
4. **Backup verification** — automated test restore mingguan
5. **Multi-environment** — support PROD + UAT + DEV dari 1 dashboard
6. **RMAN catalog integration** — pakai recovery catalog kalau multi-DB
7. **Audit log** — semua action user tersimpan untuk compliance GMP/FDA
