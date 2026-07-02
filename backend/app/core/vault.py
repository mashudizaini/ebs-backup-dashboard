"""
Credential Vault - Fernet symmetric encryption.

Master key WAJIB di env var MASTER_KEY. Tanpa ini app refuse to start.
Generate sekali:
  python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
"""
from cryptography.fernet import Fernet, InvalidToken
from app.core.config import settings


class Vault:
    def __init__(self, master_key: str | None = None):
        key = (master_key or settings.MASTER_KEY).strip()
        if not key or key.startswith("PASTE_"):
            raise RuntimeError(
                "MASTER_KEY belum di-set di .env. Generate dengan:\n"
                "  docker compose run --rm backend python -c "
                "\"from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())\""
            )
        try:
            self._fernet = Fernet(key.encode())
        except Exception as e:
            raise RuntimeError(f"MASTER_KEY tidak valid untuk Fernet: {e}")

    def encrypt(self, plaintext: str) -> str:
        if not plaintext:
            return ""
        return self._fernet.encrypt(plaintext.encode()).decode()

    def decrypt(self, ciphertext: str) -> str:
        if not ciphertext:
            return ""
        try:
            return self._fernet.decrypt(ciphertext.encode()).decode()
        except InvalidToken:
            raise RuntimeError("Decrypt gagal — master key salah atau data corrupt")


# Lazy init supaya tidak crash saat docker build (env belum ada)
_vault: Vault | None = None


def get_vault() -> Vault:
    global _vault
    if _vault is None:
        _vault = Vault()
    return _vault


# Compat shortcut
class _VaultProxy:
    def encrypt(self, s): return get_vault().encrypt(s)
    def decrypt(self, s): return get_vault().decrypt(s)


vault = _VaultProxy()
