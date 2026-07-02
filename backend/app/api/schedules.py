"""Schedule router - CRUD scheduled backup jobs."""
import json
from datetime import datetime
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

try:
    from croniter import croniter
    HAS_CRONITER = True
except ImportError:
    HAS_CRONITER = False

from app.models.database import get_db, Schedule
from app.api.schemas import ScheduleIn

router = APIRouter(prefix="/schedules", tags=["schedules"])


def _next_run(cron_expr: str) -> datetime | None:
    if not HAS_CRONITER:
        return None
    try:
        return croniter(cron_expr, datetime.utcnow()).get_next(datetime)
    except Exception:
        return None


@router.get("")
def list_schedules(db: Session = Depends(get_db)):
    rows = db.query(Schedule).order_by(Schedule.name).all()
    return [_serialize(s) for s in rows]


@router.post("")
def upsert_schedule(payload: ScheduleIn, db: Session = Depends(get_db)):
    s = db.query(Schedule).filter(Schedule.name == payload.name).first()
    data = payload.model_dump()
    data["parameters"] = json.dumps(data.pop("parameters", {}))
    if not s:
        s = Schedule(**data)
        db.add(s)
    else:
        for k, v in data.items():
            setattr(s, k, v)
    s.next_run_at = _next_run(s.cron_expression)
    db.commit()
    db.refresh(s)
    return _serialize(s)


@router.delete("/{schedule_id}")
def delete_schedule(schedule_id: int, db: Session = Depends(get_db)):
    s = db.query(Schedule).filter(Schedule.id == schedule_id).first()
    if not s:
        raise HTTPException(404)
    db.delete(s)
    db.commit()
    return {"deleted": True}


@router.post("/{schedule_id}/toggle")
def toggle_schedule(schedule_id: int, db: Session = Depends(get_db)):
    s = db.query(Schedule).filter(Schedule.id == schedule_id).first()
    if not s:
        raise HTTPException(404)
    s.enabled = not s.enabled
    if s.enabled:
        s.next_run_at = _next_run(s.cron_expression)
    db.commit()
    return _serialize(s)


def _serialize(s: Schedule) -> dict:
    return {
        "id": s.id,
        "name": s.name,
        "job_type": s.job_type,
        "cron_expression": s.cron_expression,
        "target_server_id": s.target_server_id,
        "parameters": json.loads(s.parameters) if s.parameters else {},
        "enabled": s.enabled,
        "last_run_at": s.last_run_at.isoformat() if s.last_run_at else None,
        "last_run_status": s.last_run_status,
        "next_run_at": s.next_run_at.isoformat() if s.next_run_at else None,
    }
