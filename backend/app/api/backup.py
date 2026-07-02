"""Backup operations router."""
import json
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException, BackgroundTasks
from sqlalchemy.orm import Session

from app.models.database import get_db, Server, Credential, BackupJob, SessionLocal
from app.core.config import settings
from app.services.ssh_executor import ssh_from_server
from app.scripts_templates import rman_templates
from app.api.schemas import (
    BackupOnlineIn, BackupOfflineIn, BackupArchlogIn, BackupAppIn
)

router = APIRouter(prefix="/backup", tags=["backup"])


# ============================================================
def _create_job(db: Session, job_type: str, server_id: int, params: dict) -> BackupJob:
    job = BackupJob(
        job_type=job_type,
        target_server_id=server_id,
        status="pending",
        parameters=json.dumps(params),
        started_at=datetime.utcnow(),
    )
    db.add(job)
    db.commit()
    db.refresh(job)
    return job


def _deploy_and_run(job_id: int, bash_script: str, target_dir: str):
    """Background task: SFTP script ke server, submit via nohup, update DB."""
    db = SessionLocal()
    try:
        job = db.query(BackupJob).filter(BackupJob.id == job_id).first()
        server = db.query(Server).filter(Server.id == job.target_server_id).first()
        cred = db.query(Credential).filter(
            Credential.server_id == server.id,
            Credential.cred_type.in_(["ssh_password", "ssh_key"]),
        ).first()
        if not cred:
            raise RuntimeError("Tidak ada SSH credential untuk server")

        job.status = "running"
        db.commit()

        with ssh_from_server(server, cred) as ssh:
            script_path = f"/tmp/ebs_backup_job_{job_id}.sh"
            log_path = f"/tmp/ebs_backup_job_{job_id}.log"
            pid_path = f"/tmp/ebs_backup_job_{job_id}.pid"
            ssh.upload_text(bash_script, script_path)
            pid = ssh.submit_background(script_path, log_path, pid_path)

            job.pid = pid
            job.log_path = log_path
            job.output_path = target_dir
            db.commit()
    except Exception as e:
        if job:
            job.status = "failed"
            job.error_message = str(e)
            db.commit()
    finally:
        db.close()


# ============================================================
@router.post("/online")
def trigger_online(payload: BackupOnlineIn, bg: BackgroundTasks,
                   db: Session = Depends(get_db)):
    server = db.query(Server).filter(Server.id == payload.server_id).first()
    if not server or server.role != "db":
        raise HTTPException(400, "Server bukan DB")

    job = _create_job(db, payload.job_type, server.id, payload.model_dump())

    if payload.job_type == "online_full":
        bash, target = rman_templates.rman_online_full(
            oracle_home=server.oracle_home or settings.ORACLE_HOME,
            oracle_sid=server.oracle_sid or settings.ORACLE_SID,
            staging_path=settings.BACKUP_STAGING,
            parallelism=payload.parallelism,
            compression=payload.compression,
            include_archivelog=payload.include_archivelog,
            archivelog_delete_input=payload.archivelog_delete_input,
            job_id=job.id,
        )
    else:
        bash, target = rman_templates.rman_incremental(
            oracle_home=server.oracle_home or settings.ORACLE_HOME,
            oracle_sid=server.oracle_sid or settings.ORACLE_SID,
            staging_path=settings.BACKUP_STAGING,
            level=payload.incremental_level,
            parallelism=payload.parallelism,
            job_id=job.id,
        )

    job.output_path = target
    db.commit()
    bg.add_task(_deploy_and_run, job.id, bash, target)
    return {"job_id": job.id, "status": "submitted", "target": target}


@router.post("/archivelog")
def trigger_archivelog(payload: BackupArchlogIn, bg: BackgroundTasks,
                       db: Session = Depends(get_db)):
    server = db.query(Server).filter(Server.id == payload.server_id).first()
    if not server:
        raise HTTPException(404)
    job = _create_job(db, "archivelog", server.id, payload.model_dump())
    bash, target = rman_templates.rman_archivelog(
        oracle_home=server.oracle_home or settings.ORACLE_HOME,
        oracle_sid=server.oracle_sid or settings.ORACLE_SID,
        staging_path=settings.BACKUP_STAGING,
        delete_input=payload.delete_input,
        job_id=job.id,
    )
    job.output_path = target
    db.commit()
    bg.add_task(_deploy_and_run, job.id, bash, target)
    return {"job_id": job.id, "status": "submitted", "target": target}


@router.post("/offline")
def trigger_offline(payload: BackupOfflineIn, bg: BackgroundTasks,
                    db: Session = Depends(get_db)):
    if payload.confirm_token != "SHUTDOWN_CONFIRMED":
        raise HTTPException(400, "Konfirmasi shutdown wajib (confirm_token tidak valid)")
    server = db.query(Server).filter(Server.id == payload.server_id).first()
    if not server:
        raise HTTPException(404)
    job = _create_job(db, "offline_cold", server.id, payload.model_dump())
    bash, target = rman_templates.cold_backup(
        oracle_home=server.oracle_home or settings.ORACLE_HOME,
        oracle_sid=server.oracle_sid or settings.ORACLE_SID,
        staging_path=settings.BACKUP_STAGING,
        data_paths=payload.data_paths,
        apps_base=server.apps_base if payload.stop_apps_first else None,
        fs_active=server.current_fs or "fs2",
        job_id=job.id,
    )
    job.output_path = target
    db.commit()
    bg.add_task(_deploy_and_run, job.id, bash, target)
    return {"job_id": job.id, "status": "submitted", "target": target}


@router.post("/app")
def trigger_app(payload: BackupAppIn, bg: BackgroundTasks,
                db: Session = Depends(get_db)):
    server = db.query(Server).filter(Server.id == payload.server_id).first()
    if not server or server.role != "app":
        raise HTTPException(400, "Server bukan App")

    # ----- Optional REMOTE target (stream via SSH) -----
    remote_host = None
    remote_user = None
    remote_port = 22
    if payload.remote_target_server_id:
        remote_srv = db.query(Server).filter(
            Server.id == payload.remote_target_server_id
        ).first()
        if not remote_srv:
            raise HTTPException(400, "Remote target server tidak ditemukan")
        if remote_srv.role != "db":
            raise HTTPException(
                400, "Remote target harus server DB (untuk tulis ke /backup-nya)"
            )
        # Resolve credential dari remote server untuk dapat username SSH
        from app.models.database import Credential
        rcred = db.query(Credential).filter(
            Credential.server_id == remote_srv.id,
            Credential.cred_type.in_(["ssh_password", "ssh_key"]),
        ).first()
        if not rcred:
            raise HTTPException(
                400,
                "Server DB target belum punya SSH credential. "
                "Setup credential dulu di tab Setup."
            )
        remote_host = remote_srv.host
        remote_user = rcred.username
        remote_port = remote_srv.port or 22

    job = _create_job(db, "app_fs", server.id, payload.model_dump())
    bash, target = rman_templates.app_backup(
        apps_base=server.apps_base or settings.APPS_BASE,
        fs_to_backup=payload.fs_target,
        fs_ne_path=f"{server.apps_base or settings.APPS_BASE}/fs_ne",
        staging_path=settings.BACKUP_STAGING,
        include_inst_top=payload.include_inst_top,
        job_id=job.id,
        remote_host=remote_host,
        remote_user=remote_user,
        remote_port=remote_port,
        # remote_ssh_key kosong → pakai default ~/.ssh/id_rsa di server App.
        # Pastikan applprod sudah punya SSH key authorized di server DB target.
    )
    job.output_path = target
    db.commit()
    bg.add_task(_deploy_and_run, job.id, bash, target)
    return {
        "job_id": job.id,
        "status": "submitted",
        "target": target,
        "mode": "remote_stream" if remote_host else "local",
        "remote_host": remote_host,
    }
