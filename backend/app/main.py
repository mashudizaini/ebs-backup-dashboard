"""
Oracle EBS Backup Dashboard — FastAPI entry point.

Run:
  uvicorn app.main:app --host 0.0.0.0 --port 28200 --reload
"""
from datetime import datetime
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import settings
from app.models.database import init_db
from app.api import overview, servers, backup, jobs, schedules, ssh_setup

app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    description="Dashboard backup & recovery untuk Oracle EBS R12.2 + Oracle 12.1",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def on_startup():
    init_db()


# ============================================================
# Health & meta
# ============================================================
@app.get("/")
def root():
    return {
        "name": settings.APP_NAME,
        "version": settings.APP_VERSION,
        "api_prefix": settings.API_PREFIX,
        "docs": "/docs",
    }


@app.get(settings.API_PREFIX + "/health")
def health():
    return {
        "status": "ok",
        "time": datetime.utcnow().isoformat(),
        "version": settings.APP_VERSION,
    }


# ============================================================
# Mount routers
# ============================================================
app.include_router(overview.router, prefix=settings.API_PREFIX)
app.include_router(servers.router, prefix=settings.API_PREFIX)
app.include_router(backup.router, prefix=settings.API_PREFIX)
app.include_router(jobs.router, prefix=settings.API_PREFIX)
app.include_router(schedules.router, prefix=settings.API_PREFIX)
app.include_router(ssh_setup.router, prefix=settings.API_PREFIX)
