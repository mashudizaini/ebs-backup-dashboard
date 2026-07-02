#!/bin/bash
# =====================================================================
# Oracle EBS Backup Repository — Cleanup & Restructure
# =====================================================================
# Pendekatan aman: pakai "move to quarantine" bukan rm langsung.
# Semua kandidat hapus dipindah ke /backup/_trash/ dengan timestamp.
# Setelah verifikasi 7 hari tanpa issue, jalankan purge.
#
# JALANKAN DENGAN --dry-run DULU UNTUK PREVIEW.
#
# Usage:
#   ./cleanup_backup_repo.sh --restructure  # Buat struktur folder baru
#   ./cleanup_backup_repo.sh --status       # Lihat status repo
#   ./cleanup_backup_repo.sh --dry-run      # Preview cleanup tanpa eksekusi
#   ./cleanup_backup_repo.sh --execute      # Eksekusi cleanup (ke quarantine)
#   ./cleanup_backup_repo.sh --rollback TS  # Restore dari quarantine
# =====================================================================

set -u

BACKUP_ROOT="/backup"
TRASH_ROOT="$BACKUP_ROOT/_trash"
TS=$(date +%Y%m%d_%H%M%S)
QUARANTINE_DIR="$TRASH_ROOT/cleanup_$TS"

MODE="${1:---help}"

print_help() {
cat <<'EOF'
USAGE:
  ./cleanup_backup_repo.sh --restructure    # Buat struktur folder baru
  ./cleanup_backup_repo.sh --status         # Status repository saat ini
  ./cleanup_backup_repo.sh --dry-run        # Preview cleanup tanpa eksekusi
  ./cleanup_backup_repo.sh --execute        # Eksekusi cleanup ke quarantine
  ./cleanup_backup_repo.sh --rollback TS    # Restore dari quarantine

REKOMENDASI URUTAN EKSEKUSI:
  1. ./cleanup_backup_repo.sh --status      → lihat kondisi saat ini
  2. ./cleanup_backup_repo.sh --restructure → buat /backup/staging dll
  3. Jalankan backup APP baru via dashboard
  4. ./cleanup_backup_repo.sh --dry-run     → preview yang akan dihapus
  5. Verifikasi baseline RMAN 2026 dengan test restore (separate task)
  6. ./cleanup_backup_repo.sh --execute     → pindah file lama ke quarantine
  7. Tunggu 7 hari, kalau tidak ada issue → hapus quarantine manual

KATEGORI YANG DIPINDAH KE QUARANTINE:
  • Cold backup 2019-2020 (DATA_19*, DATA_PROD_19/20*, DATA_PROD_FRESH/MASTER)
  • Cold backup 2021-2022 (DATA0X_PROD_21/22*)
  • ARCH_PROD_220704.tgz (archive log 2022 obsolete)
  • FS1_PROD_22*.tgz, FS1_PROD_230124.tgz (APP — WAJIB backup baru DULU)
  • Cold backup 2023 (DATA0X_PROD_23*, DB1210_PROD_23*)
  • Log file 2023-2024 (tar23*.log, tar24*.log)

YANG TETAP DISIMPAN (jangan disentuh):
  • RMAN baseline Mar 9 + Apr 28 2026 (60+ files, ~243 GB)
  • Semua archive log 2026 (.arc dan .bkp arch)
  • Cold backup Feb 2024 (DATA0X_PROD_240103.tgz) — safety net
  • Cold backup Des 2025 (DB_251215.tgz, bak_db_251214.tgz) — safety net
EOF
}

log() { echo "[$(date '+%H:%M:%S')] $*"; }

confirm() {
    local msg="$1"
    echo
    echo "============================================="
    echo "$msg"
    echo "============================================="
    read -p "Lanjutkan? (ketik 'YES' untuk konfirmasi): " ans
    [ "$ans" = "YES" ] || { log "Dibatalkan"; exit 1; }
}

human_size() {
    local b=$1
    if   [ $b -gt 1099511627776 ]; then echo "$((b/1099511627776)) TB"
    elif [ $b -gt 1073741824 ];    then echo "$((b/1073741824)) GB"
    elif [ $b -gt 1048576 ];       then echo "$((b/1048576)) MB"
    else                                echo "$b B"
    fi
}

# Pattern kandidat hapus (path:pattern:reason)
declare -a CLEANUP_PATTERNS=(
    "$BACKUP_ROOT/data01:DATA_19*.tgz:Cold backup 2019 (>6 thn)"
    "$BACKUP_ROOT/data01:DATA_PROD_19*.tgz:Cold backup 2019"
    "$BACKUP_ROOT/data01:DATA_PROD_20*.tgz:Cold backup 2020"
    "$BACKUP_ROOT/data01:DATA_PROD_FRESH.tgz:Cold backup awal 2019"
    "$BACKUP_ROOT/data01:DATA_PROD_MASTER_*.tgz:Cold backup master 2020"
    "$BACKUP_ROOT/data01:DATA01_PROD_20*.tgz:Cold backup data01 2020"
    "$BACKUP_ROOT/data01:DATA01_PROD_21*.tgz:Cold backup data01 2021"
    "$BACKUP_ROOT/data01:DATA01_PROD_22*.tgz:Cold backup data01 2022"
    "$BACKUP_ROOT/data02:DATA02_PROD_21*.tgz:Cold backup data02 2021"
    "$BACKUP_ROOT/data02:DATA02_PROD_22*.tgz:Cold backup data02 2022"
    "$BACKUP_ROOT/data03:DATA03_PROD_21*.tgz:Cold backup data03 2021"
    "$BACKUP_ROOT/data03:DATA03_PROD_22*.tgz:Cold backup data03 2022"
    "$BACKUP_ROOT/data04:DATA04_PROD_20*.tgz:Cold backup data04 2020"
    "$BACKUP_ROOT/data04:DATA04_PROD_21*.tgz:Cold backup data04 2021"
    "$BACKUP_ROOT/data04:DATA04_PROD_22*.tgz:Cold backup data04 2022"
    "$BACKUP_ROOT/data01:ARCH_PROD_22*.tgz:Archive log 2022 obsolete"
    "$BACKUP_ROOT/database:DATA0?_PROD_23*.tgz:Cold backup 2023"
    "$BACKUP_ROOT/database:DB1210_PROD_23*.tgz:Cold backup DB 2023"
    "$BACKUP_ROOT/data01:tar23*.log:Log file 2023"
    "$BACKUP_ROOT/data02:tar23*.log:Log file 2023"
    "$BACKUP_ROOT/data03:tar23*.log:Log file 2023"
    "$BACKUP_ROOT/data04:tar23*.log:Log file 2023"
    "$BACKUP_ROOT/data01:tar24*.log:Log file 2024"
    "$BACKUP_ROOT/data02:tar24*.log:Log file 2024"
    "$BACKUP_ROOT/data03:tar24*.log:Log file 2024"
    "$BACKUP_ROOT/data04:tar24*.log:Log file 2024"
    "$BACKUP_ROOT/database:tar23*.log:Log file 2023 database"
)

declare -a APP_CLEANUP=(
    "$BACKUP_ROOT/APPS:FS1_PROD_22*.tgz:App backup 2022 ⚠️"
    "$BACKUP_ROOT/APPS:FS1_PROD_23*.tgz:App backup 2023 ⚠️"
)

do_status() {
    log "=== STATUS BACKUP REPOSITORY ==="
    for d in "$BACKUP_ROOT"/*/; do
        [ -d "$d" ] || continue
        local sz=$(du -sb "$d" 2>/dev/null | cut -f1)
        local cnt=$(find "$d" -type f 2>/dev/null | wc -l)
        printf "  %-50s %s (%d files)\n" "$d" "$(human_size $sz)" "$cnt"
    done
    echo
    local total=$(du -sb "$BACKUP_ROOT" 2>/dev/null | cut -f1)
    log "Total: $(human_size $total)"
}

do_dry_run() {
    log "=== DRY RUN — TIDAK ADA YANG DIUBAH ==="
    local tot_sz=0 tot_cnt=0

    echo
    echo ">>> Kategori: cold backup obsolete"
    for entry in "${CLEANUP_PATTERNS[@]}"; do
        IFS=':' read -r p pat reason <<<"$entry"
        local m=$(find "$p" -maxdepth 1 -name "$pat" -type f 2>/dev/null)
        if [ -n "$m" ]; then
            while IFS= read -r f; do
                local sz=$(stat -c%s "$f" 2>/dev/null || echo 0)
                tot_sz=$((tot_sz + sz))
                tot_cnt=$((tot_cnt + 1))
                printf "  [%s] %s  →  %s\n" "$(human_size $sz)" "$f" "$reason"
            done <<<"$m"
        fi
    done

    echo
    echo ">>> Kategori: app backup lama (PASTIKAN BACKUP BARU DULU)"
    for entry in "${APP_CLEANUP[@]}"; do
        IFS=':' read -r p pat reason <<<"$entry"
        local m=$(find "$p" -maxdepth 1 -name "$pat" -type f 2>/dev/null)
        if [ -n "$m" ]; then
            while IFS= read -r f; do
                local sz=$(stat -c%s "$f" 2>/dev/null || echo 0)
                tot_sz=$((tot_sz + sz))
                tot_cnt=$((tot_cnt + 1))
                printf "  [%s] %s  →  %s\n" "$(human_size $sz)" "$f" "$reason"
            done <<<"$m"
        fi
    done

    echo
    log "RINGKASAN: $tot_cnt file, $(human_size $tot_sz) akan ke quarantine"
    log "Eksekusi: $0 --execute"
}

do_execute() {
    confirm "Pindah file backup lama ke quarantine ($QUARANTINE_DIR). File TIDAK dihapus, masih bisa di-rollback."
    mkdir -p "$QUARANTINE_DIR"
    echo "Cleanup at $TS" >"$QUARANTINE_DIR/_README.txt"
    local moved=0 tot_sz=0

    for entry in "${CLEANUP_PATTERNS[@]}"; do
        IFS=':' read -r p pat reason <<<"$entry"
        for f in $(find "$p" -maxdepth 1 -name "$pat" -type f 2>/dev/null); do
            local sz=$(stat -c%s "$f")
            local dest="$QUARANTINE_DIR$(dirname "$f")"
            mkdir -p "$dest"
            mv "$f" "$dest/"
            echo "$(date '+%H:%M:%S') MOVE $f → $dest/ ($reason)" >>"$QUARANTINE_DIR/_manifest.log"
            moved=$((moved + 1))
            tot_sz=$((tot_sz + sz))
            log "Moved: $(basename $f) ($(human_size $sz))"
        done
    done

    confirm "Sekarang akan pindah APP backup lama (FS1_PROD_22*, FS1_PROD_23*). PASTIKAN BACKUP BARU SUDAH ADA."
    for entry in "${APP_CLEANUP[@]}"; do
        IFS=':' read -r p pat reason <<<"$entry"
        for f in $(find "$p" -maxdepth 1 -name "$pat" -type f 2>/dev/null); do
            local sz=$(stat -c%s "$f")
            local dest="$QUARANTINE_DIR$(dirname "$f")"
            mkdir -p "$dest"
            mv "$f" "$dest/"
            echo "$(date '+%H:%M:%S') MOVE $f → $dest/ ($reason)" >>"$QUARANTINE_DIR/_manifest.log"
            moved=$((moved + 1))
            tot_sz=$((tot_sz + sz))
            log "Moved: $(basename $f) ($(human_size $sz)) ⚠️"
        done
    done

    log "=== CLEANUP SELESAI ==="
    log "$moved file dipindah, $(human_size $tot_sz) di quarantine"
    log "Lokasi: $QUARANTINE_DIR"
    log "Rollback: $0 --rollback $TS"
}

do_restructure() {
    log "=== MEMBUAT STRUKTUR FOLDER BARU ==="
    mkdir -p "$BACKUP_ROOT/staging/database/full"
    mkdir -p "$BACKUP_ROOT/staging/database/incremental"
    mkdir -p "$BACKUP_ROOT/staging/database/archivelog"
    mkdir -p "$BACKUP_ROOT/staging/database/controlfile"
    mkdir -p "$BACKUP_ROOT/staging/database/cold"
    mkdir -p "$BACKUP_ROOT/staging/application/fs1"
    mkdir -p "$BACKUP_ROOT/staging/application/fs2"
    mkdir -p "$BACKUP_ROOT/staging/application/config"
    mkdir -p "$BACKUP_ROOT/staging/logs"
    mkdir -p "$BACKUP_ROOT/archive"
    mkdir -p "$TRASH_ROOT"

    if id oraprod >/dev/null 2>&1; then
        chown -R oraprod:dba "$BACKUP_ROOT/staging" "$BACKUP_ROOT/archive" 2>/dev/null
        log "Ownership set ke oraprod:dba"
    fi
    chmod -R 755 "$BACKUP_ROOT/staging" "$BACKUP_ROOT/archive" 2>/dev/null

    log "Struktur folder baru selesai. Verifikasi:"
    find "$BACKUP_ROOT/staging" "$BACKUP_ROOT/archive" -type d
}

do_rollback() {
    local ts="$1"
    local qd="$TRASH_ROOT/cleanup_$ts"
    [ -d "$qd" ] || { log "ERROR: $qd tidak ada"; exit 1; }
    confirm "Restore semua file dari $qd ke lokasi asalnya?"
    cd "$qd"
    for f in $(find . -type f ! -name "_*.log" ! -name "_README.txt"); do
        local original="${f#.}"
        local d=$(dirname "$original")
        mkdir -p "$d"
        mv "$f" "$original"
        log "Restored: $original"
    done
    log "Rollback selesai. Folder $qd bisa dihapus manual kalau kosong."
}

case "$MODE" in
    --restructure) do_restructure ;;
    --status)      do_status ;;
    --dry-run)     do_dry_run ;;
    --execute)     do_execute ;;
    --rollback)    do_rollback "${2:-}" ;;
    --help|*)      print_help ;;
esac
