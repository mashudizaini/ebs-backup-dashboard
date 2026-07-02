"""
SSH Key Setup utility.

Tujuan: permudah setup SSH passwordless dari satu server ke server lain
(misal: applprod@ckd-app -> oraprod@ckd-db untuk remote stream backup).

Endpoint:
  POST /api/v1/ssh-setup/generate-key
       Generate ~/.ssh/id_rsa di server source kalau belum ada.
       Return public key untuk Anda copy manual.

  POST /api/v1/ssh-setup/copy-id
       Otomatis tambahkan public key dari server source ke authorized_keys
       di server target. Butuh password target SEMENTARA (tidak disimpan).

  POST /api/v1/ssh-setup/test
       Test SSH passwordless dari source ke target (verifikasi setelah setup).
"""
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.models.database import get_db, Server, Credential
from app.services.ssh_executor import ssh_from_server, SSHExecutor
from app.core.vault import vault

router = APIRouter(prefix="/ssh-setup", tags=["ssh-setup"])


# ============================================================
# Schemas
# ============================================================
class GenerateKeyIn(BaseModel):
    source_server_id: int            # Server tempat key di-generate (mis. App server)
    key_type: str = "rsa"            # rsa | ed25519
    key_bits: int = 4096             # untuk RSA
    overwrite: bool = False          # kalau True, overwrite key yang ada


class CopyIdIn(BaseModel):
    source_server_id: int            # Server asal (yang punya private key)
    target_server_id: int            # Server tujuan (DB)
    target_username: str             # User di target (mis. "oraprod")
    target_password: str             # Password sementara, TIDAK disimpan
    # Optional: ganti port untuk target kalau bukan 22
    target_port: Optional[int] = None


class TestSetupIn(BaseModel):
    source_server_id: int
    target_server_id: int
    target_username: str


# ============================================================
def _get_ssh_from_id(server_id: int, db: Session) -> SSHExecutor:
    server = db.query(Server).filter(Server.id == server_id).first()
    if not server:
        raise HTTPException(404, f"Server {server_id} tidak ditemukan")
    cred = db.query(Credential).filter(
        Credential.server_id == server.id,
        Credential.cred_type.in_(["ssh_password", "ssh_key"]),
    ).first()
    if not cred:
        raise HTTPException(400, f"Server {server.name} belum punya SSH credential")
    return ssh_from_server(server, cred)


# ============================================================
# 1. Generate key di server source
# ============================================================
@router.post("/generate-key")
def generate_key(payload: GenerateKeyIn, db: Session = Depends(get_db)):
    """
    Generate ~/.ssh/id_rsa (atau id_ed25519) di server source.
    Return public key untuk di-copy manual ke server tujuan.
    """
    src = db.query(Server).filter(Server.id == payload.source_server_id).first()
    if not src:
        raise HTTPException(404, "Source server tidak ditemukan")

    key_name = "id_rsa" if payload.key_type == "rsa" else "id_ed25519"

    try:
        with _get_ssh_from_id(src.id, db) as ssh:
            # 1. Pastikan ~/.ssh ada dengan permission benar
            ssh.run("mkdir -p ~/.ssh && chmod 700 ~/.ssh")

            # 2. Cek apakah key sudah ada
            r = ssh.run(f"test -f ~/.ssh/{key_name} && echo EXIST || echo NOT_EXIST",
                       timeout=5)
            key_exists = "EXIST" in r.stdout

            if key_exists and not payload.overwrite:
                # Key sudah ada, return public key yang existing
                pub = ssh.run(f"cat ~/.ssh/{key_name}.pub").stdout.strip()
                user_at_host = ssh.run("whoami; hostname").stdout.strip().replace("\n", "@")
                return {
                    "status": "already_exists",
                    "message": f"SSH key {key_name} sudah ada di {user_at_host}. Pakai overwrite=true untuk regenerate.",
                    "public_key": pub,
                    "key_path_remote": f"~/.ssh/{key_name}",
                }

            # 3. Generate key baru
            if payload.key_type == "rsa":
                gen_cmd = (
                    f'ssh-keygen -t rsa -b {payload.key_bits} '
                    f'-f ~/.ssh/{key_name} -N "" -C "ebs-backup-dashboard-$(date +%Y%m%d)"'
                )
            else:
                gen_cmd = (
                    f'ssh-keygen -t ed25519 '
                    f'-f ~/.ssh/{key_name} -N "" -C "ebs-backup-dashboard-$(date +%Y%m%d)"'
                )

            # Hapus key existing kalau overwrite
            if payload.overwrite:
                ssh.run(f"rm -f ~/.ssh/{key_name} ~/.ssh/{key_name}.pub")

            r = ssh.run(gen_cmd, timeout=30)
            if not r.ok:
                raise HTTPException(500, f"ssh-keygen gagal: {r.stderr}")

            # 4. Ambil public key
            pub = ssh.run(f"cat ~/.ssh/{key_name}.pub").stdout.strip()
            user_at_host = ssh.run("whoami; hostname").stdout.strip().replace("\n", "@")

            return {
                "status": "generated",
                "message": f"SSH key baru di-generate di {user_at_host}",
                "public_key": pub,
                "key_path_remote": f"~/.ssh/{key_name}",
                "manual_copy_command": (
                    f'# Cara manual copy ke target server (jalankan dari source):\n'
                    f'echo "{pub}" | ssh USER@TARGET_HOST '
                    f'"mkdir -p ~/.ssh && chmod 700 ~/.ssh && '
                    f'cat >> ~/.ssh/authorized_keys && '
                    f'chmod 600 ~/.ssh/authorized_keys"'
                ),
            }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(500, f"Error: {e}")


# ============================================================
# 2. Copy public key ke server tujuan (otomatis, butuh password sementara)
# ============================================================
@router.post("/copy-id")
def copy_id(payload: CopyIdIn, db: Session = Depends(get_db)):
    """
    Setara `ssh-copy-id` di command line:
    1. Ambil public key dari server source (yang sudah di-generate)
    2. Login ke target server dengan password yang dikirim (SEMENTARA)
    3. Append public key ke ~/.ssh/authorized_keys di target user
    4. Set permission yang benar
    5. Password target TIDAK disimpan setelah operasi selesai

    Setelah ini, SSH dari source -> target via key sudah bisa.
    """
    src = db.query(Server).filter(Server.id == payload.source_server_id).first()
    tgt = db.query(Server).filter(Server.id == payload.target_server_id).first()
    if not src or not tgt:
        raise HTTPException(404, "Source atau target server tidak ditemukan")

    if not payload.target_password:
        raise HTTPException(400, "Password target kosong")

    # Step 1: ambil public key dari source
    pub_key = None
    src_user = None
    try:
        with _get_ssh_from_id(src.id, db) as ssh:
            # Cek mana yang ada: id_rsa.pub atau id_ed25519.pub
            r = ssh.run(
                "cat ~/.ssh/id_rsa.pub 2>/dev/null || "
                "cat ~/.ssh/id_ed25519.pub 2>/dev/null || "
                "echo NO_KEY"
            )
            pub_key = r.stdout.strip()
            if "NO_KEY" in pub_key or not pub_key:
                raise HTTPException(
                    400,
                    "Belum ada public key di server source. "
                    "Jalankan generate-key dulu."
                )
            src_user_host = ssh.run("whoami && hostname").stdout.strip()
            src_user = src_user_host.split("\n")[0]
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(500, f"Error membaca key dari source: {e}")

    # Step 2: connect ke target dengan password sementara, inject key
    tgt_port = payload.target_port or tgt.port or 22
    try:
        # Buat SSHExecutor manual dengan password yang user kasih
        with SSHExecutor(
            host=tgt.host,
            port=tgt_port,
            username=payload.target_username,
            password=payload.target_password,
        ) as tssh:
            # Setup .ssh dir dengan permission benar
            setup_cmd = (
                "mkdir -p ~/.ssh && chmod 700 ~/.ssh && "
                "touch ~/.ssh/authorized_keys && "
                "chmod 600 ~/.ssh/authorized_keys"
            )
            r = tssh.run(setup_cmd, timeout=10)
            if not r.ok:
                raise HTTPException(500, f"Setup .ssh dir gagal: {r.stderr}")

            # Cek apakah key sudah ada di authorized_keys (avoid duplicate)
            # Pakai fingerprint sebagai pembanding (ambil kolom 1+2 dari pub key)
            key_signature = " ".join(pub_key.split()[:2])
            check_cmd = (
                f"grep -F '{key_signature}' ~/.ssh/authorized_keys >/dev/null "
                f"&& echo EXIST || echo NEW"
            )
            r = tssh.run(check_cmd, timeout=10)
            already_exists = "EXIST" in r.stdout

            if already_exists:
                tgt_host = tssh.run("hostname").stdout.strip()
                return {
                    "status": "already_authorized",
                    "message": (
                        f"Key dari {src_user}@{src.host} sudah ada di "
                        f"authorized_keys {payload.target_username}@{tgt_host}. "
                        f"Skip."
                    ),
                }

            # Append key
            # Pakai shell quoting yang aman: write via heredoc
            append_cmd = (
                f"cat >> ~/.ssh/authorized_keys << 'PUBKEY_EOF'\n"
                f"{pub_key}\n"
                f"PUBKEY_EOF"
            )
            r = tssh.run(append_cmd, timeout=10)
            if not r.ok:
                raise HTTPException(500, f"Append key gagal: {r.stderr}")

            # Verifikasi permission ulang
            tssh.run("chmod 600 ~/.ssh/authorized_keys && chmod 700 ~/.ssh")
            tgt_user_host = tssh.run("whoami && hostname").stdout.strip()
            tgt_user = tgt_user_host.split("\n")[0]
            tgt_host_name = tgt_user_host.split("\n")[1] if "\n" in tgt_user_host else tgt.host

            return {
                "status": "key_installed",
                "message": (
                    f"Public key dari {src_user}@{src.host} berhasil ditambahkan "
                    f"ke {tgt_user}@{tgt_host_name}"
                ),
                "source": f"{src_user}@{src.host}",
                "target": f"{tgt_user}@{tgt_host_name}",
                "next_step": "Jalankan endpoint /ssh-setup/test untuk verifikasi.",
            }
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(500, f"Login ke target gagal (password salah?): {e}")


# ============================================================
# 3. Test SSH passwordless source -> target
# ============================================================
@router.post("/test")
def test_setup(payload: TestSetupIn, db: Session = Depends(get_db)):
    """
    Verifikasi: dari server source, bisa SSH ke target user@host tanpa password.
    """
    src = db.query(Server).filter(Server.id == payload.source_server_id).first()
    tgt = db.query(Server).filter(Server.id == payload.target_server_id).first()
    if not src or not tgt:
        raise HTTPException(404, "Server tidak ditemukan")

    try:
        with _get_ssh_from_id(src.id, db) as ssh:
            test_cmd = (
                f"ssh -o BatchMode=yes -o StrictHostKeyChecking=accept-new "
                f"-o ConnectTimeout=10 "
                f"{payload.target_username}@{tgt.host} "
                f"'echo SSH_OK_$(whoami)_$(hostname)'"
            )
            r = ssh.run(test_cmd, timeout=20)
            if r.ok and "SSH_OK_" in r.stdout:
                return {
                    "ok": True,
                    "message": "SSH passwordless berfungsi",
                    "output": r.stdout.strip(),
                }
            else:
                return {
                    "ok": False,
                    "message": "SSH passwordless GAGAL",
                    "stdout": r.stdout,
                    "stderr": r.stderr,
                    "hint": (
                        "Cek: (1) key sudah di authorized_keys target? "
                        "(2) permission ~/.ssh dan ~/.ssh/authorized_keys di target benar? "
                        "(3) sshd di target allow PubkeyAuthentication?"
                    ),
                }
    except Exception as e:
        raise HTTPException(500, f"Error test: {e}")
