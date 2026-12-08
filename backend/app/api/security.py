"""Authorization checks shared by protected portal APIs."""

import threading
import time
from typing import Any, Dict, Optional, Tuple

from fastapi import HTTPException, status
from google.api_core import exceptions as google_exceptions

from app.firebase import get_db_client

# Every protected request checks the caller's therapist or admin record. Cache
# those lookups briefly so a busy dashboard does not spend a Firestore read on
# each call. Access changes made through the portal clear the cache at once.
ACCESS_CACHE_TTL_SECONDS = 120.0
_access_cache: Dict[Tuple[str, str], Tuple[float, Optional[Dict[str, Any]]]] = {}
_access_cache_lock = threading.Lock()

QUOTA_EXCEEDED_DETAIL = (
    "The database has reached its usage quota. Data is safe, but it cannot be "
    "loaded until the quota resets. Please try again later."
)


def quota_exceeded_error() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
        detail=QUOTA_EXCEEDED_DETAIL,
    )


def invalidate_access_cache(uid: Optional[str] = None) -> None:
    """Forget cached access records for one user, or for everyone."""
    with _access_cache_lock:
        if uid is None:
            _access_cache.clear()
            return
        for key in [key for key in _access_cache if key[1] == uid]:
            _access_cache.pop(key, None)


def _cached_profile(db_client: Any, collection: str, uid: str) -> Optional[Dict[str, Any]]:
    """Return the document data (None when missing), cached for a short time."""
    key = (collection, uid)
    now = time.monotonic()
    with _access_cache_lock:
        cached = _access_cache.get(key)
        if cached and now - cached[0] < ACCESS_CACHE_TTL_SECONDS:
            return cached[1]

    try:
        snapshot = db_client.collection(collection).document(uid).get()
    except google_exceptions.ResourceExhausted as err:
        raise quota_exceeded_error() from err
    profile = (snapshot.to_dict() or {}) if snapshot.exists else None

    with _access_cache_lock:
        _access_cache[key] = (now, profile)
    return profile


def require_verified_therapist(decoded: Dict[str, Any]) -> None:
    """Require a currently approved therapist, using Firestore as authority."""
    uid = decoded.get("uid")
    if not uid:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid authenticated user",
        )

    if decoded.get("role") == "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Therapist access required",
        )

    verified = bool(decoded.get("verified", False))
    db_client = get_db_client()
    if db_client:
        profile = _cached_profile(db_client, "therapists", uid)
        if profile is not None:
            verified = bool(profile.get("verified", False))
            account_status = str(profile.get("status") or "").lower()
            if account_status in {"suspended", "revoked", "rejected", "inactive"}:
                verified = False

    if not verified:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Verified therapist access required",
        )


def require_portal_user(decoded: Dict[str, Any]) -> None:
    """Allow administrators or currently approved therapists."""
    if decoded.get("role") == "admin":
        return

    db_client = get_db_client()
    uid = decoded.get("uid")
    if db_client and uid:
        if _cached_profile(db_client, "admins", uid) is not None:
            return

    require_verified_therapist(decoded)
