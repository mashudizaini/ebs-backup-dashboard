"""Jobs router - history, live log, cancel."""
import json
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.models.database import get_db, BackupJob, Server, Credential
from app.services.ssh_executor import ssh_from_server

router = APIRouter(prefix="/jobs", tags=["jobs"])


@router.get("")
def list_jobs(
    db: Session = Depends(get_db),
    limit: int = 50,
    status: str | None = None,
    job_type: str | None = None,
):
    q = db.query(BackupJob)
    if status:
        q = q.filter(BackupJob.status == status)
    if job_type:
        q = q.filter(BackupJob.job_type == job_type)
    rows = q.order_by(BackupJob.id.desc()).limit(limit).all()
    return [_serialize(j) for j in rows]


@router.get("/{job_id}")
def get_job(job_id: int, tail_lines: int = 200, db: Session = Depends(get_db)):
    job = db.query(BackupJob).filter(BackupJob.id == job_id).first()
    if not job:
        raise HTTPException(404)

    live_log = ""
    is_alive = False

    # Kalau status masih running, polling ke server
    if job.status == "running" and job.pid and job.log_path:
        try:
            server = db.query(Server).filter(Server.id == job.target_server_id).first()
            cred = db.query(Credential).filter(
                Credential.server_id == server.id,
                Credential.cred_type.in_(["ssh_password", "ssh_key"]),
            ).first()
            with ssh_from_server(server, cred) as ssh:
                is_alive = ssh.is_pid_alive(job.pid)
                live_log = ssh.tail_log(job.log_path, tail_lines)
                # Update final status kalau process sudah selesai
                if not is_alive:
                    manifest_path = f"{job.output_path}/manifest.json"
                    r = ssh.run(f"cat {manifest_path} 2>/dev/null || echo '{{}}'")
                    try:
                        data = json.loads(r.stdout.strip())
                        if data.get("status"):
                            job.status = data["status"]
                        if data.get("total_size_bytes"):
                            job.total_size_bytes = data["total_size_bytes"]
                        if data.get("file_count"):
                            job.file_count = data["file_count"]
                        job.finished_at = datetime.utcnow()
                        if job.started_at:
                            job.duration_sec = int(
                                (job.finished_at - job.started_at).total_seconds()
                            )
                        db.commit()
                    except Exception:
                        pass
        except Exception as e:
            live_log = f"[Error baca log: {e}]"

    return {
        **_serialize(job),
        "pid_alive": is_alive,
        "live_log": live_log,
        "parameters_parsed": json.loads(job.parameters) if job.parameters else {},
    }


@router.post("/{job_id}/cancel")
def cancel_job(job_id: int, db: Session = Depends(get_db)):
    job = db.query(BackupJob).filter(BackupJob.id == job_id).first()
    if not job or not job.pid:
        raise HTTPException(404, "Job atau PID tidak ada")

    server = db.query(Server).filter(Server.id == job.target_server_id).first()
    cred = db.query(Credential).filter(
        Credential.server_id == server.id,
        Credential.cred_type.in_(["ssh_password", "ssh_key"]),
    ).first()

    with ssh_from_server(server, cred) as ssh:
        killed = ssh.kill_pid(job.pid, sig=15)

    job.status = "cancelled"
    job.finished_at = datetime.utcnow()
    db.commit()
    return {"job_id": job_id, "killed": killed}


def _serialize(j: BackupJob) -> dict:
    return {
        "id": j.id,
        "job_type": j.job_type,
        "status": j.status,
        "target_server_id": j.target_server_id,
        "triggered_by": j.triggered_by,
        "started_at": j.started_at.isoformat() if j.started_at else None,
        "finished_at": j.finished_at.isoformat() if j.finished_at else None,
        "duration_sec": j.duration_sec,
        "output_path": j.output_path,
        "log_path": j.log_path,
        "pid": j.pid,
        "total_size_bytes": j.total_size_bytes,
        "file_count": j.file_count,
        "rman_tag": j.rman_tag,
        "parameters": j.parameters,
        "error_message": j.error_message,
    }
