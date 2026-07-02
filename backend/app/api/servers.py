"""Servers & Credentials router."""
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.models.database import get_db, Server, Credential
from app.core.vault import vault
from app.services.ssh_executor import ssh_from_server
from app.api.schemas import ServerIn, CredentialIn, TestConnectionIn

router = APIRouter(prefix="/servers", tags=["servers"])


@router.get("")
def list_servers(db: Session = Depends(get_db)):
    rows = db.query(Server).order_by(Server.role, Server.name).all()
    return [_serialize(s) for s in rows]


@router.post("")
def upsert_server(payload: ServerIn, db: Session = Depends(get_db)):
    s = db.query(Server).filter(Server.name == payload.name).first()
    data = payload.model_dump()
    if not s:
        s = Server(**data)
        db.add(s)
    else:
        for k, v in data.items():
            setattr(s, k, v)
    db.commit()
    db.refresh(s)
    return _serialize(s)


@router.delete("/{server_id}")
def delete_server(server_id: int, db: Session = Depends(get_db)):
    s = db.query(Server).filter(Server.id == server_id).first()
    if not s:
        raise HTTPException(404)
    db.delete(s)
    db.commit()
    return {"deleted": True}


@router.post("/credentials")
def upsert_credential(payload: CredentialIn, db: Session = Depends(get_db)):
    enc_secret = vault.encrypt(payload.secret)
    enc_pass = vault.encrypt(payload.key_passphrase) if payload.key_passphrase else None

    cred = db.query(Credential).filter(
        Credential.server_id == payload.server_id,
        Credential.cred_type == payload.cred_type,
    ).first()
    if not cred:
        cred = Credential(
            server_id=payload.server_id,
            cred_type=payload.cred_type,
            username=payload.username,
            secret_encrypted=enc_secret,
            key_passphrase_encrypted=enc_pass,
        )
        db.add(cred)
    else:
        cred.username = payload.username
        cred.secret_encrypted = enc_secret
        cred.key_passphrase_encrypted = enc_pass
    db.commit()
    return {"id": cred.id, "status": "saved"}


@router.get("/{server_id}/credentials")
def list_credentials(server_id: int, db: Session = Depends(get_db)):
    """Return list credential types saja (TIDAK pernah decrypt secret)."""
    rows = db.query(Credential).filter(Credential.server_id == server_id).all()
    return [
        {"id": c.id, "cred_type": c.cred_type, "username": c.username,
         "has_passphrase": bool(c.key_passphrase_encrypted)}
        for c in rows
    ]


@router.post("/test-connection")
def test_connection(payload: TestConnectionIn, db: Session = Depends(get_db)):
    s = db.query(Server).filter(Server.id == payload.server_id).first()
    if not s:
        raise HTTPException(404, "Server tidak ditemukan")
    cred = db.query(Credential).filter(
        Credential.server_id == s.id,
        Credential.cred_type.in_(["ssh_password", "ssh_key"]),
    ).first()
    if not cred:
        return {"ok": False, "error": "Belum ada SSH credential untuk server ini"}
    try:
        with ssh_from_server(s, cred) as ssh:
            r = ssh.run("hostname && uname -a && whoami && echo '---' "
                        "&& df -h /backup 2>/dev/null || true", timeout=15)
            return {"ok": r.ok, "output": r.stdout, "error": r.stderr if not r.ok else None}
    except Exception as e:
        return {"ok": False, "error": str(e)}


def _serialize(s: Server) -> dict:
    return {
        "id": s.id, "name": s.name, "role": s.role,
        "host": s.host, "port": s.port,
        "oracle_sid": s.oracle_sid, "oracle_home": s.oracle_home,
        "apps_base": s.apps_base, "current_fs": s.current_fs,
        "endpoint_url": s.endpoint_url, "bucket": s.bucket, "region": s.region,
        "share_path": s.share_path, "protocol": s.protocol,
        "enabled": s.enabled, "notes": s.notes,
    }
