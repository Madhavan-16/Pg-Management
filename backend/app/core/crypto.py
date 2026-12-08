"""Application-level encryption for identity documents and ID numbers.

Files use envelope encryption: every file gets its own random data key, and only that key is
encrypted with the master key(s) from ``DOCUMENT_ENCRYPTION_KEYS``. Rotating the master key
therefore only requires re-wrapping the small data keys, not re-encrypting every file.
"""

import base64
import hashlib
import logging
from functools import lru_cache

from cryptography.fernet import Fernet, InvalidToken, MultiFernet

from app.core.config import settings

logger = logging.getLogger("app.crypto")

FERNET_TOKEN_PREFIX = "gAAAAA"


class DecryptionError(Exception):
    pass


def generate_key() -> str:
    return Fernet.generate_key().decode()


@lru_cache
def _master() -> MultiFernet:
    keys = list(settings.DOCUMENT_ENCRYPTION_KEYS)
    if not keys:
        # Development fallback so the app runs without configuration. Production refuses to start without keys.
        logger.warning("DOCUMENT_ENCRYPTION_KEYS is not set; deriving a development key from SECRET_KEY")
        digest = hashlib.sha256(f"documents:{settings.SECRET_KEY}".encode()).digest()
        keys = [base64.urlsafe_b64encode(digest).decode()]
    return MultiFernet([Fernet(key.encode()) for key in keys])


def encrypt_text(value: str) -> str:
    return _master().encrypt(value.encode()).decode()


def decrypt_text(token: str) -> str:
    try:
        return _master().decrypt(token.encode()).decode()
    except InvalidToken as exc:
        raise DecryptionError("Unable to decrypt value; check DOCUMENT_ENCRYPTION_KEYS") from exc


def encrypt_file(data: bytes) -> tuple[bytes, str]:
    """Return ``(ciphertext, wrapped_data_key)``."""
    data_key = Fernet.generate_key()
    ciphertext = Fernet(data_key).encrypt(data)
    return ciphertext, _master().encrypt(data_key).decode()


def decrypt_file(ciphertext: bytes, wrapped_key: str) -> bytes:
    try:
        data_key = _master().decrypt(wrapped_key.encode())
        return Fernet(data_key).decrypt(ciphertext)
    except InvalidToken as exc:
        raise DecryptionError("Unable to decrypt document; check DOCUMENT_ENCRYPTION_KEYS") from exc


def rewrap_key(wrapped_key: str) -> str:
    """Re-encrypt a data key with the current primary master key."""
    return _master().rotate(wrapped_key.encode()).decode()


def mask_identifier(value: str | None, visible: int = 4) -> str | None:
    if not value:
        return None
    compact = value.replace(" ", "").replace("-", "")
    if len(compact) <= visible:
        return "X" * len(compact)
    return "X" * (len(compact) - visible) + compact[-visible:]
