"""Pydantic schemas (request/response models)."""
from typing import Optional, Dict, Any, List
from pydantic import BaseModel


# ============================================================
# Server
# ============================================================
class ServerIn(BaseModel):
    name: str
    role: str
    host: str
    port: int = 22
    oracle_sid: Optional[str] = None
    oracle_home: Optional[str] = None
    apps_base: Optional[str] = None
    current_fs: Optional[str] = None
    endpoint_url: Optional[str] = None
    bucket: Optional[str] = None
    region: Optional[str] = None
    share_path: Optional[str] = None
    protocol: Optional[str] = None
    notes: Optional[str] = None
    enabled: bool = True


class ServerOut(ServerIn):
    id: int


# ============================================================
# Credential
# ============================================================
class CredentialIn(BaseModel):
    server_id: int
    cred_type: str
    username: Optional[str] = None
    secret: str
    key_passphrase: Optional[str] = None


class TestConnectionIn(BaseModel):
    server_id: int


# ============================================================
# Backup
# ============================================================
class BackupOnlineIn(BaseModel):
    server_id: int
    job_type: str = "online_full"
    incremental_level: int = 1
    parallelism: int = 4
    compression: bool = True
    include_archivelog: bool = True
    archivelog_delete_input: bool = False


class BackupOfflineIn(BaseModel):
    server_id: int
    data_paths: List[str] = ["/data01", "/data02", "/data03", "/data04"]
    stop_apps_first: bool = True
    confirm_token: str


class BackupArchlogIn(BaseModel):
    server_id: int
    delete_input: bool = True


class BackupAppIn(BaseModel):
    server_id: int
    fs_target: str = "fs2"
    include_inst_top: bool = True
    # Remote streaming target (optional): kirim tar via SSH ke server lain
    # Misal: server App disk penuh → backup di-stream ke server DB yang punya /backup
    remote_target_server_id: Optional[int] = None


# ============================================================
# Schedule
# ============================================================
class ScheduleIn(BaseModel):
    name: str
    job_type: str
    cron_expression: str
    target_server_id: int
    parameters: Dict[str, Any] = {}
    enabled: bool = True


# ============================================================
# Replication
# ============================================================
class ReplicationIn(BaseModel):
    source_backup_job_id: int
    target_server_id: int
