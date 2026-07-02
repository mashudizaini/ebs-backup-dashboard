"""
RMAN & tar script templates untuk Oracle 12.1 + EBS R12.2.

Setiap template return bash script lengkap yang:
  1. Set environment Oracle
  2. Buat target directory
  3. Tulis RMAN command file inline (heredoc)
  4. Eksekusi RMAN / tar
  5. Tulis manifest.json di akhir untuk dashboard parse hasil
"""
from datetime import datetime


def _timestamp() -> str:
    return datetime.now().strftime("%Y%m%d_%H%M%S")


# ============================================================
# 1. RMAN ONLINE FULL BACKUP (Hot Backup)
# ============================================================
def rman_online_full(
    oracle_home: str,
    oracle_sid: str,
    staging_path: str,
    parallelism: int = 4,
    compression: bool = True,
    include_archivelog: bool = True,
    archivelog_delete_input: bool = False,
    job_id: int = 0,
) -> tuple[str, str]:
    """Return (bash_script, target_dir)."""
    ts = _timestamp()
    target_dir = f"{staging_path}/database/full/{oracle_sid}_{ts}"
    compress = "AS COMPRESSED BACKUPSET" if compression else "AS BACKUPSET"

    channels = "\n".join([
        f"  ALLOCATE CHANNEL ch{i+1} DEVICE TYPE DISK "
        f"FORMAT '{target_dir}/DB_FULL_{oracle_sid}_{ts}_%U.bkp';"
        for i in range(parallelism)
    ])
    release = "\n".join([f"  RELEASE CHANNEL ch{i+1};"
                          for i in range(parallelism)])

    archlog_block = ""
    if include_archivelog:
        del_input = "DELETE INPUT" if archivelog_delete_input else ""
        archlog_block = f"""
  BACKUP {compress}
    FORMAT '{target_dir}/ARCH_{oracle_sid}_{ts}_%U.bkp'
    ARCHIVELOG ALL {del_input};
"""

    rman_cmd = f"""CONNECT TARGET /

RUN {{
  CONFIGURE CONTROLFILE AUTOBACKUP ON;
  CONFIGURE CONTROLFILE AUTOBACKUP FORMAT FOR DEVICE TYPE DISK TO '{target_dir}/CTL_{oracle_sid}_{ts}_%F.bkp';
  CONFIGURE SNAPSHOT CONTROLFILE NAME TO '{target_dir}/snapcf_{oracle_sid}.f';

{channels}

  BACKUP {compress}
    FORMAT '{target_dir}/DB_FULL_{oracle_sid}_{ts}_%U.bkp'
    DATABASE
    PLUS ARCHIVELOG;
{archlog_block}
  BACKUP CURRENT CONTROLFILE FORMAT '{target_dir}/CTL_{oracle_sid}_{ts}_%U.bkp';
  BACKUP SPFILE FORMAT '{target_dir}/SPFILE_{oracle_sid}_{ts}_%U.bkp';

{release}

  CROSSCHECK BACKUP;
}}

LIST BACKUP SUMMARY;
REPORT SCHEMA;
EXIT;
"""

    bash = f"""#!/bin/bash
# RMAN ONLINE FULL — Job {job_id}
set -e
export ORACLE_HOME={oracle_home}
export ORACLE_SID={oracle_sid}
export PATH=$ORACLE_HOME/bin:$PATH
export NLS_DATE_FORMAT='YYYY-MM-DD HH24:MI:SS'

TARGET_DIR="{target_dir}"
RCV="$TARGET_DIR/rman_cmd.rcv"
LOG="$TARGET_DIR/rman_session.log"

echo "[$(date)] === RMAN ONLINE FULL START ==="
echo "[$(date)] DB: $ORACLE_SID  HOME: $ORACLE_HOME"
echo "[$(date)] Target: $TARGET_DIR"

mkdir -p "$TARGET_DIR"

cat > "$RCV" << 'RMAN_EOF'
{rman_cmd}
RMAN_EOF

rman target / cmdfile="$RCV" log="$LOG" append
RC=$?
echo "[$(date)] RMAN exit code: $RC"

if [ $RC -eq 0 ]; then
    cat > "$TARGET_DIR/manifest.json" << MANIFEST
{{
  "job_id": {job_id},
  "job_type": "online_full",
  "oracle_sid": "$ORACLE_SID",
  "finished_at": "$(date '+%Y-%m-%d %H:%M:%S')",
  "target_dir": "$TARGET_DIR",
  "total_size_bytes": $(du -sb "$TARGET_DIR" | cut -f1),
  "file_count": $(ls -1 "$TARGET_DIR"/*.bkp 2>/dev/null | wc -l),
  "status": "success"
}}
MANIFEST
    echo "[$(date)] === SUCCESS ==="
    exit 0
else
    cat > "$TARGET_DIR/manifest.json" << MANIFEST
{{"job_id": {job_id}, "status": "failed", "exit_code": $RC}}
MANIFEST
    echo "[$(date)] === FAILED ==="
    exit $RC
fi
"""
    return bash, target_dir


# ============================================================
# 2. RMAN INCREMENTAL (Level 0 baseline atau Level 1)
# ============================================================
def rman_incremental(
    oracle_home: str,
    oracle_sid: str,
    staging_path: str,
    level: int = 1,
    parallelism: int = 4,
    job_id: int = 0,
) -> tuple[str, str]:
    ts = _timestamp()
    target_dir = f"{staging_path}/database/incremental/{oracle_sid}_L{level}_{ts}"

    channels = "\n".join([f"  ALLOCATE CHANNEL ch{i+1} DEVICE TYPE DISK;"
                          for i in range(parallelism)])
    release = "\n".join([f"  RELEASE CHANNEL ch{i+1};"
                          for i in range(parallelism)])

    rman_cmd = f"""CONNECT TARGET /
RUN {{
{channels}
  BACKUP AS COMPRESSED BACKUPSET
    INCREMENTAL LEVEL {level}
    FORMAT '{target_dir}/DB_INC{level}_{oracle_sid}_{ts}_%U.bkp'
    DATABASE
    PLUS ARCHIVELOG;
{release}
}}
LIST BACKUP SUMMARY;
EXIT;
"""

    bash = f"""#!/bin/bash
# RMAN INCREMENTAL L{level} — Job {job_id}
set -e
export ORACLE_HOME={oracle_home}
export ORACLE_SID={oracle_sid}
export PATH=$ORACLE_HOME/bin:$PATH

TARGET_DIR="{target_dir}"
RCV="$TARGET_DIR/rman_cmd.rcv"
LOG="$TARGET_DIR/rman_session.log"

echo "[$(date)] === RMAN INCREMENTAL L{level} START ==="
mkdir -p "$TARGET_DIR"

cat > "$RCV" << 'RMAN_EOF'
{rman_cmd}
RMAN_EOF

rman target / cmdfile="$RCV" log="$LOG" append
RC=$?

if [ $RC -eq 0 ]; then
    cat > "$TARGET_DIR/manifest.json" << MANIFEST
{{
  "job_id": {job_id},
  "job_type": "online_incremental",
  "level": {level},
  "finished_at": "$(date '+%Y-%m-%d %H:%M:%S')",
  "target_dir": "$TARGET_DIR",
  "total_size_bytes": $(du -sb "$TARGET_DIR" | cut -f1),
  "file_count": $(ls -1 "$TARGET_DIR"/*.bkp 2>/dev/null | wc -l),
  "status": "success"
}}
MANIFEST
fi
exit $RC
"""
    return bash, target_dir


# ============================================================
# 3. ARCHIVELOG-ONLY BACKUP
# ============================================================
def rman_archivelog(
    oracle_home: str,
    oracle_sid: str,
    staging_path: str,
    delete_input: bool = True,
    job_id: int = 0,
) -> tuple[str, str]:
    ts = _timestamp()
    target_dir = f"{staging_path}/database/archivelog/{datetime.now().strftime('%Y%m%d')}"
    del_clause = "DELETE INPUT" if delete_input else ""

    rman_cmd = f"""CONNECT TARGET /
RUN {{
  ALLOCATE CHANNEL ch1 DEVICE TYPE DISK;
  ALLOCATE CHANNEL ch2 DEVICE TYPE DISK;
  BACKUP AS COMPRESSED BACKUPSET
    FORMAT '{target_dir}/ARCH_{oracle_sid}_{ts}_%U.bkp'
    ARCHIVELOG ALL {del_clause};
  BACKUP CURRENT CONTROLFILE FORMAT '{target_dir}/CTL_{oracle_sid}_{ts}_%U.bkp';
  RELEASE CHANNEL ch1;
  RELEASE CHANNEL ch2;
}}
EXIT;
"""

    bash = f"""#!/bin/bash
# ARCHIVELOG BACKUP — Job {job_id}
set -e
export ORACLE_HOME={oracle_home}
export ORACLE_SID={oracle_sid}
export PATH=$ORACLE_HOME/bin:$PATH

TARGET_DIR="{target_dir}"
RCV="$TARGET_DIR/rman_cmd_{ts}.rcv"
LOG="$TARGET_DIR/rman_session_{ts}.log"

echo "[$(date)] === ARCHIVELOG BACKUP START ==="
mkdir -p "$TARGET_DIR"

cat > "$RCV" << 'RMAN_EOF'
{rman_cmd}
RMAN_EOF

rman target / cmdfile="$RCV" log="$LOG" append
RC=$?

if [ $RC -eq 0 ]; then
    cat > "$TARGET_DIR/manifest_{ts}.json" << MANIFEST
{{
  "job_id": {job_id},
  "job_type": "archivelog",
  "finished_at": "$(date '+%Y-%m-%d %H:%M:%S')",
  "target_dir": "$TARGET_DIR",
  "total_size_bytes": $(du -sb "$TARGET_DIR" | cut -f1),
  "file_count": $(ls -1 "$TARGET_DIR"/*.bkp 2>/dev/null | wc -l),
  "status": "success"
}}
MANIFEST
fi
# Also write to manifest.json (latest)
cp "$TARGET_DIR/manifest_{ts}.json" "$TARGET_DIR/manifest.json" 2>/dev/null || true
exit $RC
"""
    return bash, target_dir


# ============================================================
# 4. OFFLINE COLD BACKUP — Shutdown EBS, shutdown DB, tar, startup
# ============================================================
def cold_backup(
    oracle_home: str,
    oracle_sid: str,
    staging_path: str,
    data_paths: list[str],
    apps_base: str | None = None,
    fs_active: str = "fs2",
    job_id: int = 0,
) -> tuple[str, str]:
    """⚠️ Akan SHUTDOWN database. Hanya untuk maintenance window."""
    ts = _timestamp()
    target_dir = f"{staging_path}/database/cold/{oracle_sid}_{ts}"

    tar_cmds = "\n".join([
        f'echo "[$(date)] Tar {dp}..."; '
        f'tar czf "$TARGET_DIR/COLD_{oracle_sid}_$(basename {dp})_{ts}.tgz" '
        f'-C "$(dirname {dp})" "$(basename {dp})" 2>&1 | tail -10'
        for dp in data_paths
    ])

    apps_section = ""
    if apps_base:
        env_script = f"{apps_base}/EBSapps.env"
        apps_section = f"""
echo "[$(date)] === Stop EBS apps tier ({fs_active}) ==="
# Catatan: harus jalan sebagai user applmgr dan punya APPS password
# Disarankan setup ke wallet, atau buat script terpisah yang sudah di-test
su - applmgr -c "source {env_script} {fs_active.upper()} && \\
    \\$ADMIN_SCRIPTS_HOME/adstpall.sh apps/PASSWORD_TO_BE_REPLACED" || \\
    echo "WARN: adstpall returned non-zero (may already be down)"
"""
        apps_startup = f"""
echo "[$(date)] === Start EBS apps tier ==="
su - applmgr -c "source {env_script} {fs_active.upper()} && \\
    \\$ADMIN_SCRIPTS_HOME/adstrtal.sh apps/PASSWORD_TO_BE_REPLACED" || \\
    echo "WARN: adstrtal returned non-zero"
"""
    else:
        apps_startup = ""

    bash = f"""#!/bin/bash
# ⚠️ COLD BACKUP — Job {job_id}
set -e
export ORACLE_HOME={oracle_home}
export ORACLE_SID={oracle_sid}
export PATH=$ORACLE_HOME/bin:$PATH

TARGET_DIR="{target_dir}"
LOG_FILE="$TARGET_DIR/cold_backup.log"
mkdir -p "$TARGET_DIR"
exec > >(tee -a "$LOG_FILE") 2>&1

echo "[$(date)] === COLD BACKUP START ==="
{apps_section}

echo "[$(date)] === Shutdown database ==="
sqlplus -s / as sysdba << 'SQL_EOF'
SHUTDOWN IMMEDIATE
EXIT
SQL_EOF

if [ $? -ne 0 ]; then
    echo "[$(date)] FATAL: shutdown failed"
    cat > "$TARGET_DIR/manifest.json" << MANIFEST
{{"job_id": {job_id}, "status": "failed", "stage": "shutdown"}}
MANIFEST
    exit 10
fi

echo "[$(date)] === DB DOWN. Starting cold tar ==="
{tar_cmds}

echo "[$(date)] === Startup database ==="
sqlplus -s / as sysdba << 'SQL_EOF'
STARTUP
EXIT
SQL_EOF

{apps_startup}

cat > "$TARGET_DIR/manifest.json" << MANIFEST
{{
  "job_id": {job_id},
  "job_type": "offline_cold",
  "oracle_sid": "$ORACLE_SID",
  "finished_at": "$(date '+%Y-%m-%d %H:%M:%S')",
  "target_dir": "$TARGET_DIR",
  "total_size_bytes": $(du -sb "$TARGET_DIR" | cut -f1),
  "file_count": $(ls -1 "$TARGET_DIR"/*.tgz 2>/dev/null | wc -l),
  "status": "success"
}}
MANIFEST

echo "[$(date)] === COLD BACKUP SUCCESS ==="
exit 0
"""
    return bash, target_dir


# ============================================================
# 5. APPLICATION BACKUP — FS1/FS2 (R12.2)
# ============================================================
def app_backup(
    apps_base: str,
    fs_to_backup: str,
    fs_ne_path: str,
    staging_path: str,
    include_inst_top: bool = True,
    exclude_logs: bool = True,
    job_id: int = 0,
    # ----- REMOTE TARGET (optional): stream hasil tar via SSH ke server lain -----
    remote_host: str | None = None,       # e.g. "ckd-db" atau IP
    remote_user: str | None = None,       # e.g. "oraprod"
    remote_port: int = 22,
    remote_ssh_key: str | None = None,    # path private key di server App (untuk SSH ke DB)
) -> tuple[str, str]:
    """
    Backup EBS application tier (FS1/FS2/both).

    Mode:
    - LOCAL (default): tar dituliskan ke {staging_path}/application/... di server App
    - REMOTE (kalau remote_host diisi): tar di-stream via SSH pipe langsung ke server lain.
      Pola: tar czf - <fs> | ssh user@remote "cat > /backup/.../APP.tgz"
      Berguna saat disk server App penuh / tidak ada partisi backup.
    """
    ts = _timestamp()
    target_dir = f"{staging_path}/application/{fs_to_backup}/PROD_{ts}"
    is_remote = bool(remote_host)

    exclude_patterns = [
        "--exclude=*/logs/*", "--exclude=*/log/*",
        "--exclude=*/tmp/*", "--exclude=*/temp/*",
        "--exclude=*.listener_*.log",
    ] if exclude_logs else []
    exclude_str = " ".join(exclude_patterns)

    fs_list = []
    if fs_to_backup in ("fs1", "both"):
        fs_list.append("fs1")
    if fs_to_backup in ("fs2", "both"):
        fs_list.append("fs2")

    # SSH option string untuk mode remote
    ssh_opts = f"-p {remote_port} -o StrictHostKeyChecking=accept-new -o BatchMode=yes"
    if remote_ssh_key:
        ssh_opts += f" -i {remote_ssh_key}"
    ssh_dest = f"{remote_user}@{remote_host}" if is_remote else ""

    tar_cmds = []
    for fs in fs_list:
        tgz_name = f"APP_PROD_{fs.upper()}_{ts}.tgz"
        if is_remote:
            # Stream via SSH pipe
            tar_cmds.append(
                f'echo "[$(date)] Stream tar {fs} → {ssh_dest}:{target_dir}/{tgz_name}"; '
                f'tar cf - {exclude_str} -C "{apps_base}" {fs} '
                f'| gzip -c '
                f'| ssh {ssh_opts} {ssh_dest} '
                f'"cat > {target_dir}/{tgz_name}"'
            )
        else:
            tar_cmds.append(
                f'echo "[$(date)] Tar {fs}..."; '
                f'tar czf "$TARGET_DIR/{tgz_name}" '
                f'{exclude_str} -C "{apps_base}" {fs} 2>&1 | tail -20'
            )

    if include_inst_top:
        tgz_name = f"APP_PROD_FS_NE_{ts}.tgz"
        if is_remote:
            tar_cmds.append(
                f'echo "[$(date)] Stream tar fs_ne → {ssh_dest}:{target_dir}/{tgz_name}"; '
                f'tar cf - {exclude_str} -C "$(dirname {fs_ne_path})" "$(basename {fs_ne_path})" '
                f'| gzip -c | ssh {ssh_opts} {ssh_dest} '
                f'"cat > {target_dir}/{tgz_name}"'
            )
        else:
            tar_cmds.append(
                f'echo "[$(date)] Tar fs_ne..."; '
                f'tar czf "$TARGET_DIR/{tgz_name}" '
                f'{exclude_str} -C "$(dirname {fs_ne_path})" "$(basename {fs_ne_path})" 2>&1 | tail -20'
            )

    # --------------------- BUILD BASH ---------------------
    if is_remote:
        # Mode REMOTE: target dir dibuat DI SERVER DB via SSH dulu, manifest juga di sana,
        # tapi log lokal disimpan di /tmp server App untuk dashboard polling.
        bash = f"""#!/bin/bash
# APP BACKUP (REMOTE STREAM) — Job {job_id}  Target: {fs_to_backup}
# Source: this server (app tier)
# Destination: {ssh_dest}:{target_dir}
set -e
LOG_FILE="/tmp/ebs_backup_job_{job_id}.log"
exec > >(tee -a "$LOG_FILE") 2>&1

echo "[$(date)] === APP BACKUP START (REMOTE MODE) ==="
echo "[$(date)] APPS_BASE: {apps_base}"
echo "[$(date)] FS: {fs_to_backup}"
echo "[$(date)] Remote dest: {ssh_dest}:{target_dir}"

# Buat target dir di server DB
ssh {ssh_opts} {ssh_dest} "mkdir -p {target_dir}"

# Test connection sekali (early-fail kalau key/network problem)
ssh {ssh_opts} {ssh_dest} "echo SSH_OK_$(hostname)" || {{
    echo "[$(date)] FATAL: SSH ke {ssh_dest} gagal. Cek key/network."
    exit 11
}}

# Eksekusi semua tar stream
{chr(10).join(tar_cmds)}

# Tulis manifest di server DB
REMOTE_SIZE=$(ssh {ssh_opts} {ssh_dest} "du -sb {target_dir} | cut -f1")
REMOTE_COUNT=$(ssh {ssh_opts} {ssh_dest} "ls -1 {target_dir}/*.tgz 2>/dev/null | wc -l")
MANIFEST_JSON="{{\\"job_id\\": {job_id}, \\"job_type\\": \\"app_fs\\", \\"fs_target\\": \\"{fs_to_backup}\\", \\"mode\\": \\"remote_stream\\", \\"finished_at\\": \\"$(date '+%Y-%m-%d %H:%M:%S')\\", \\"target_dir\\": \\"{target_dir}\\", \\"source_host\\": \\"$(hostname)\\", \\"target_host\\": \\"{remote_host}\\", \\"total_size_bytes\\": $REMOTE_SIZE, \\"file_count\\": $REMOTE_COUNT, \\"status\\": \\"success\\"}}"
ssh {ssh_opts} {ssh_dest} "echo '$MANIFEST_JSON' > {target_dir}/manifest.json"

echo "[$(date)] === APP BACKUP SUCCESS ==="
echo "[$(date)] Size: $REMOTE_SIZE bytes ($((REMOTE_SIZE/1024/1024/1024)) GB)"
echo "[$(date)] Files: $REMOTE_COUNT"
exit 0
"""
    else:
        # Mode LOCAL (original)
        bash = f"""#!/bin/bash
# APP BACKUP — Job {job_id}  Target: {fs_to_backup}
set -e
TARGET_DIR="{target_dir}"
LOG_FILE="$TARGET_DIR/app_backup.log"
mkdir -p "$TARGET_DIR"
exec > >(tee -a "$LOG_FILE") 2>&1

echo "[$(date)] === APP BACKUP START ==="
echo "[$(date)] APPS_BASE: {apps_base}"
echo "[$(date)] FS: {fs_to_backup}"

{chr(10).join(tar_cmds)}

cat > "$TARGET_DIR/manifest.json" << MANIFEST
{{
  "job_id": {job_id},
  "job_type": "app_fs",
  "fs_target": "{fs_to_backup}",
  "finished_at": "$(date '+%Y-%m-%d %H:%M:%S')",
  "target_dir": "$TARGET_DIR",
  "total_size_bytes": $(du -sb "$TARGET_DIR" | cut -f1),
  "file_count": $(ls -1 "$TARGET_DIR"/*.tgz 2>/dev/null | wc -l),
  "status": "success"
}}
MANIFEST

echo "[$(date)] === APP BACKUP SUCCESS ==="
exit 0
"""
    return bash, target_dir


# ============================================================
# 6. RSYNC ke Synology (replication)
# ============================================================
def rsync_replication(
    source_path: str,
    target_host: str,
    target_user: str,
    target_path: str,
    target_port: int = 22,
    bandwidth_limit_kbps: int = 0,
    job_id: int = 0,
) -> tuple[str, str]:
    """Generate rsync command untuk sync ke Synology via SSH."""
    ts = _timestamp()
    log_dir = f"/tmp/ebs_repl_{job_id}"
    bw = f"--bwlimit={bandwidth_limit_kbps}" if bandwidth_limit_kbps > 0 else ""

    bash = f"""#!/bin/bash
# RSYNC REPLICATION — Job {job_id}
set -e
mkdir -p {log_dir}
LOG="{log_dir}/rsync_{ts}.log"

echo "[$(date)] === RSYNC START ==="
echo "[$(date)] Source: {source_path}"
echo "[$(date)] Target: {target_user}@{target_host}:{target_path}"

rsync -avz --progress {bw} \\
    -e "ssh -p {target_port} -o StrictHostKeyChecking=accept-new" \\
    --stats \\
    "{source_path}/" \\
    "{target_user}@{target_host}:{target_path}/" 2>&1 | tee "$LOG"

RC=${{PIPESTATUS[0]}}

cat > "{log_dir}/manifest.json" << MANIFEST
{{
  "job_id": {job_id},
  "job_type": "replication_rsync",
  "source": "{source_path}",
  "target": "{target_user}@{target_host}:{target_path}",
  "finished_at": "$(date '+%Y-%m-%d %H:%M:%S')",
  "status": "$([ $RC -eq 0 ] && echo success || echo failed)",
  "exit_code": $RC
}}
MANIFEST

exit $RC
"""
    return bash, log_dir


# ============================================================
# 7. MinIO replication (via mc client)
# ============================================================
def minio_replication(
    source_path: str,
    minio_alias: str,
    bucket: str,
    target_prefix: str,
    job_id: int = 0,
) -> tuple[str, str]:
    """Sync local folder ke MinIO bucket. Asumsi mc sudah ter-config di server."""
    ts = _timestamp()
    log_dir = f"/tmp/ebs_minio_{job_id}"

    bash = f"""#!/bin/bash
# MINIO REPLICATION — Job {job_id}
set -e
mkdir -p {log_dir}
LOG="{log_dir}/mc_{ts}.log"

echo "[$(date)] === MINIO MIRROR START ==="
echo "[$(date)] Source: {source_path}"
echo "[$(date)] Target: {minio_alias}/{bucket}/{target_prefix}"

# Asumsi mc alias sudah di-set:
#   mc alias set {minio_alias} https://endpoint ACCESS SECRET
mc mirror --overwrite \\
    "{source_path}" \\
    "{minio_alias}/{bucket}/{target_prefix}" 2>&1 | tee "$LOG"

RC=${{PIPESTATUS[0]}}

cat > "{log_dir}/manifest.json" << MANIFEST
{{
  "job_id": {job_id},
  "job_type": "replication_minio",
  "source": "{source_path}",
  "target": "{minio_alias}/{bucket}/{target_prefix}",
  "finished_at": "$(date '+%Y-%m-%d %H:%M:%S')",
  "status": "$([ $RC -eq 0 ] && echo success || echo failed)",
  "exit_code": $RC
}}
MANIFEST

exit $RC
"""
    return bash, log_dir
