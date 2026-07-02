"""
Database models untuk metadata dashboard (SQLite).

Tables:
  - servers          : DB / App server / Synology / MinIO
  - credentials      : SSH key/pass, Oracle pwd (encrypted)
  - backup_jobs      : History eksekusi backup
  - schedules        : Cron-style scheduled jobs
  - replication_jobs : Job replikasi staging -> Synology/MinIO
  - settings_kv      : Key-value config dinamis
"""
from datetime import datetime
from sqlalchemy import (
    create_engine, Column, Integer, String, Float, DateTime, Boolean,
    Text, ForeignKey, BigInteger
)
from sqlalchemy.orm import declarative_base, sessionmaker, relationship
from app.core.config import settings

# SQLite + multi-thread untuk FastAPI background tasks
engine = create_engine(
    settings.DATABASE_URL,
    connect_args={"check_same_thread": False} if "sqlite" in settings.DATABASE_URL else {},
    echo=False,
)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
Base = declarative_base()


# ============================================================
class Server(Base):
    __tablename__ = "servers"

    id = Column(Integer, primary_key=True)
    name = Column(String(64), nullable=False, unique=True)
    role = Column(String(32), nullable=False)   # db | app | synology | minio
    host = Column(String(128), nullable=False)
    port = Column(Integer, default=22)

    # Oracle/EBS-specific
    oracle_sid = Column(String(16))
    oracle_home = Column(String(255))
    apps_base = Column(String(255))
    current_fs = Column(String(8))               # fs1 | fs2

    # MinIO-specific
    endpoint_url = Column(String(255))
    bucket = Column(String(128))
    region = Column(String(32))

    # Synology-specific
    share_path = Column(String(255))
    protocol = Column(String(16))                # rsync_ssh | smb | nfs

    enabled = Column(Boolean, default=True)
    notes = Column(Text)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)

    credentials = relationship("Credential", back_populates="server",
                              cascade="all, delete-orphan")


# ============================================================
class Credential(Base):
    __tablename__ = "credentials"

    id = Column(Integer, primary_key=True)
    server_id = Column(Integer, ForeignKey("servers.id"), nullable=False)
    cred_type = Column(String(32), nullable=False)
    # ssh_password | ssh_key | oracle_sys | oracle_apps | minio | synology
    username = Column(String(128))
    secret_encrypted = Column(Text, nullable=False)
    key_passphrase_encrypted = Column(Text)
    created_at = Column(DateTime, default=datetime.utcnow)

    server = relationship("Server", back_populates="credentials")


# ============================================================
class BackupJob(Base):
    __tablename__ = "backup_jobs"

    id = Column(Integer, primary_key=True)
    job_type = Column(String(32), nullable=False)
    # online_full | online_incremental | offline_cold | archivelog | app_fs

    target_server_id = Column(Integer, ForeignKey("servers.id"))
    triggered_by = Column(String(64), default="manual")
    status = Column(String(16), default="pending")
    # pending | running | success | failed | cancelled

    started_at = Column(DateTime)
    finished_at = Column(DateTime)
    duration_sec = Column(Integer)

    output_path = Column(String(512))
    total_size_bytes = Column(BigInteger)
    file_count = Column(Integer)
    rman_tag = Column(String(64))
    pid = Column(Integer)
    log_path = Column(String(512))

    parameters = Column(Text)
    error_message = Column(Text)

    created_at = Column(DateTime, default=datetime.utcnow)


# ============================================================
class Schedule(Base):
    __tablename__ = "schedules"

    id = Column(Integer, primary_key=True)
    name = Column(String(128), nullable=False, unique=True)
    job_type = Column(String(32), nullable=False)
    cron_expression = Column(String(64), nullable=False)
    target_server_id = Column(Integer, ForeignKey("servers.id"))

    parameters = Column(Text)
    enabled = Column(Boolean, default=True)

    last_run_at = Column(DateTime)
    last_run_status = Column(String(16))
    last_run_job_id = Column(Integer)
    next_run_at = Column(DateTime)

    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


# ============================================================
class ReplicationJob(Base):
    __tablename__ = "replication_jobs"

    id = Column(Integer, primary_key=True)
    source_backup_job_id = Column(Integer, ForeignKey("backup_jobs.id"))
    target_server_id = Column(Integer, ForeignKey("servers.id"), nullable=False)

    method = Column(String(16), nullable=False)   # rsync | mc | aws_s3
    status = Column(String(16), default="pending")

    source_path = Column(String(512))
    target_path = Column(String(512))
    bytes_transferred = Column(BigInteger)
    avg_speed_mbps = Column(Float)

    started_at = Column(DateTime)
    finished_at = Column(DateTime)
    duration_sec = Column(Integer)
    error_message = Column(Text)
    checksum_verified = Column(Boolean, default=False)

    created_at = Column(DateTime, default=datetime.utcnow)


# ============================================================
class SettingKV(Base):
    __tablename__ = "settings_kv"

    key = Column(String(64), primary_key=True)
    value = Column(Text)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


# ============================================================
def init_db():
    """Create all tables idempotently."""
    Base.metadata.create_all(bind=engine)


def get_db():
    """FastAPI dependency."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
