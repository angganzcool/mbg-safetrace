import base64
import hashlib
import json
from datetime import datetime, timedelta, timezone
from typing import Optional

from cryptography.fernet import Fernet
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt
from passlib.context import CryptContext
from sqlalchemy.orm import Session

from ..config import settings
from ..database import get_db
from ..models import UserAccount

pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")
bearer_scheme = HTTPBearer(auto_error=False)


def _get_fernet() -> Fernet:
    raw = settings.CONTACT_ENCRYPTION_KEY.encode("utf-8")
    # Derive a valid 32-byte urlsafe base64 key deterministically if needed
    digest = hashlib.sha256(raw).digest()
    key = base64.urlsafe_b64encode(digest)
    return Fernet(key)


def encrypt_contact(plain: str) -> bytes:
    return _get_fernet().encrypt(plain.encode("utf-8"))


def decrypt_contact(token: bytes) -> str:
    return _get_fernet().decrypt(token).decode("utf-8")


def hash_password(password: str) -> str:
    return pwd_context.hash(password)


def verify_password(plain: str, hashed: str) -> bool:
    return pwd_context.verify(plain, hashed)


def create_access_token(data: dict, expires_delta: Optional[timedelta] = None) -> str:
    to_encode = data.copy()
    expire = datetime.now(timezone.utc) + (
        expires_delta or timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    )
    to_encode.update({"exp": expire})
    return jwt.encode(to_encode, settings.SECRET_KEY, algorithm=settings.ALGORITHM)


def get_current_user_optional(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> Optional[UserAccount]:
    if not credentials:
        return None
    try:
        payload = jwt.decode(
            credentials.credentials, settings.SECRET_KEY, algorithms=[settings.ALGORITHM]
        )
        user_id: Optional[str] = payload.get("sub")
        if not user_id:
            return None
    except JWTError:
        return None
    return db.query(UserAccount).filter(UserAccount.id == user_id, UserAccount.active.is_(True)).first()


def get_current_user(
    user: Optional[UserAccount] = Depends(get_current_user_optional),
) -> UserAccount:
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Autentikasi diperlukan",
        )
    return user


def require_roles(*allowed_roles: str, always_enforce: bool = False):
    """Enforce JWT + role check when REQUIRE_AUTH is enabled or always_enforce=True."""
    def _dep(
        user: Optional[UserAccount] = Depends(get_current_user_optional),
    ) -> Optional[UserAccount]:
        if not settings.REQUIRE_AUTH and not always_enforce:
            return user
        if not user:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Autentikasi diperlukan",
            )
        if allowed_roles and user.role not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Peran tidak memiliki izin untuk aksi ini",
            )
        return user

    return _dep


def compute_event_hash(
    *,
    batch_id: str,
    event_type: str,
    server_time: datetime,
    temperature_c: Optional[float],
    photo_key: Optional[str],
    note: Optional[str],
    prev_hash: Optional[str],
) -> str:
    """Compute SHA-256 hash over event payload + previous hash for append-only integrity."""
    payload = {
        "batch_id": batch_id,
        "event_type": event_type,
        "server_time": server_time.astimezone(timezone.utc).isoformat(),
        "temperature_c": float(temperature_c) if temperature_c is not None else None,
        "photo_key": photo_key,
        "note": note,
        "prev_hash": prev_hash or "",
    }
    serialized = json.dumps(payload, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(serialized.encode("utf-8")).hexdigest()


def verify_event_chain(events: list) -> bool:
    """Verify that every event's prev_hash and hash match the append-only chain."""
    expected_prev: Optional[str] = None
    for ev in events:
        if (ev.prev_hash or None) != expected_prev:
            return False
        recomputed = compute_event_hash(
            batch_id=ev.batch_id,
            event_type=ev.event_type,
            server_time=ev.server_time if ev.server_time.tzinfo else ev.server_time.replace(tzinfo=timezone.utc),
            temperature_c=float(ev.temperature_c) if ev.temperature_c is not None else None,
            photo_key=ev.photo_key,
            note=ev.note,
            prev_hash=ev.prev_hash,
        )
        if ev.hash != recomputed:
            return False
        expected_prev = ev.hash
    return True
