"""Overview (dashboard summary) & disk space monitoring."""
from datetime import datetime, timedelta
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.models.database import get_db, BackupJob, Server, Credential
from app.services.ssh_executor import ssh_from_server

router = APIRouter(tags=["overview"])


@router.get("/overview")
def overview(db: Session = Depends(get_db)):
    now = datetime.utcnow()
    last_7 = now - timedelta(days=7)
    last_30 = now - timedelta(days=30)

    jobs_7d = db.query(BackupJob).filter(BackupJob.created_at >= last_7).all()
    jobs_30d_count = db.query(BackupJob).filter(BackupJob.created_at >= last_30).count()
    success_7d = sum(1 for j in jobs_7d if j.status == "success")
    failed_7d = sum(1 for j in jobs_7d if j.status == "failed")
    running_now = db.query(BackupJob).filter(BackupJob.status == "running").count()

    last_full = (
        db.query(BackupJob)
        .filter(BackupJob.job_type == "online_full", BackupJob.status == "success")
        .order_by(BackupJob.finished_at.desc())
        .first()
    )
    last_archlog = (
        db.query(BackupJob)
        .filter(BackupJob.job_type == "archivelog", BackupJob.status == "success")
        .order_by(BackupJob.finished_at.desc())
        .first()
    )
    last_app = (
        db.query(BackupJob)
        .filter(BackupJob.job_type == "app_fs", BackupJob.status == "success")
        .order_by(BackupJob.finished_at.desc())
        .first()
    )

    rpo_minutes = None
    if last_archlog and last_archlog.finished_at:
        rpo_minutes = int((now - last_archlog.finished_at).total_seconds() / 60)

    warnings = []
    if not last_full:
        warnings.append({"level": "high",
                         "msg": "Belum ada full backup sukses tercatat"})
    elif (now - last_full.finished_at).days > 7:
        warnings.append({"level": "high",
                         "msg": "Full backup terakhir >7 hari yang lalu"})
    if not last_app:
        warnings.append({"level": "critical",
                         "msg": "Belum ada app backup tercatat — risiko sangat tinggi"})
    elif (now - last_app.finished_at).days > 30:
        warnings.append({"level": "critical",
                         "msg": "App backup terakhir >30 hari yang lalu"})
    if rpo_minutes is not None and rpo_minutes > 1440:
        warnings.append({"level": "high",
                         "msg": f"RPO {rpo_minutes // 60} jam — archivelog tertinggal"})

    return {
        "last_full_backup": last_full.finished_at.isoformat() if last_full else None,
        "last_archlog_backup": last_archlog.finished_at.isoformat() if last_archlog else None,
        "last_app_backup": last_app.finished_at.isoformat() if last_app else None,
        "rpo_minutes": rpo_minutes,
        "success_7d": success_7d,
        "failed_7d": failed_7d,
        "running_now": running_now,
        "jobs_30d": jobs_30d_count,
        "warnings": warnings,
    }


@router.get("/disk-space")
def disk_space(db: Session = Depends(get_db)):
    results = []
    servers = db.query(Server).filter(Server.enabled == True).all()
    for s in servers:
        if s.role not in ("db", "app"):
            continue
        cred = db.query(Credential).filter(
            Credential.server_id == s.id,
            Credential.cred_type.in_(["ssh_password", "ssh_key"]),
        ).first()
        if not cred:
            results.append({"server": s.name, "host": s.host, "role": s.role,
                            "error": "Tidak ada SSH credential"})
            continue
        try:
            with ssh_from_server(s, cred) as ssh:
                r = ssh.run("df -h -B 1G | tail -n +2", timeout=15)
                mounts = []
                for line in r.stdout.strip().split("\n"):
                    parts = line.split()
                    if len(parts) < 6:
                        continue
                    fs, size, used, avail, pct, mp = (
                        parts[0], parts[1], parts[2], parts[3], parts[4], parts[5]
                    )
                    mounts.append({
                        "filesystem": fs,
                        "size_gb": size.rstrip("G"),
                        "used_gb": used.rstrip("G"),
                        "avail_gb": avail.rstrip("G"),
                        "use_percent": int(pct.rstrip("%")),
                        "mount_point": mp,
                    })
                results.append({"server": s.name, "host": s.host,
                                "role": s.role, "mounts": mounts})
        except Exception as e:
            results.append({"server": s.name, "host": s.host, "role": s.role,
                            "error": str(e)})
    return {"results": results, "fetched_at": datetime.utcnow().isoformat()}
