"""
Konfigurasi pusat untuk Oracle EBS Backup Dashboard.

Semua setting yang sensitif HARUS lewat env var, bukan hardcoded.
"""
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", case_sensitive=True, extra="ignore")

    # ----- App -----
    APP_NAME: str = "Oracle EBS Backup Dashboard"
    APP_VERSION: str = "1.0.0"
    API_PREFIX: str = "/api/v1"
    DEBUG: bool = False
    BACKEND_PORT: int = 28200

    # ----- Database -----
    DATABASE_URL: str = "sqlite:////app/data/ebs_backup.db"

    # ----- Master encryption key untuk vault -----
    MASTER_KEY: str = ""

    # ----- CORS -----
    CORS_ORIGINS: str = "http://localhost:28201,http://127.0.0.1:28201"

    # ----- Default paths (bisa di-override per-server lewat UI) -----
    BACKUP_ROOT: str = "/backup"
    BACKUP_STAGING: str = "/backup/staging"
    BACKUP_ARCHIVE: str = "/backup/archive"
    BACKUP_TRASH: str = "/backup/_trash"

    ORACLE_HOME: str = "/u01/app/oracle/product/12.1.0/dbhome_1"
    ORACLE_SID: str = "PROD"
    APPS_BASE: str = "/u01/install/PROD"

    # ----- SSH -----
    SSH_CONNECT_TIMEOUT: int = 15
    SSH_COMMAND_TIMEOUT: int = 300

    # ----- Retention defaults -----
    RETENTION_FULL_KEEP: int = 2
    RETENTION_INCREMENTAL_DAYS: int = 14
    RETENTION_ARCHIVELOG_DAYS: int = 7
    RETENTION_APP_KEEP: int = 2

    @property
    def cors_origins_list(self) -> list[str]:
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]


settings = Settings()
