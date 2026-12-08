"""In-process AI job runner with Firestore-backed job records.

Jobs run on a small thread pool inside the API process, so the clinical
assistant does not depend on a Redis broker or a separate Celery worker. Each
job is recorded in the ``ai_tasks`` collection (Admin SDK only; client rules
deny it by default) with its owner, status, result and error. That record is
what the portal polls, what survives a page refresh, and what enforces that a
therapist can only read their own jobs.
"""

from __future__ import annotations

import logging
import uuid
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from typing import Any, Callable, Dict, Optional, cast

from app.ai import AIServiceError
from app.firebase import get_db_client
from app.tasks import AITaskError

logger = logging.getLogger(__name__)

COLLECTION = "ai_tasks"
ACTIVE_STATUSES = {"queued", "processing"}
# A job that has not finished in this time is reported as failed. Covers slow
# providers and an API instance that restarted while a job was running.
JOB_STALE_AFTER = timedelta(seconds=180)
KINDS = {"summarize", "action_items", "progress_report"}

_executor = ThreadPoolExecutor(max_workers=2, thread_name_prefix="ai-job")


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _collection():
    client = get_db_client()
    if client is None:
        raise RuntimeError("Firestore not configured")
    return client.collection(COLLECTION)


def _as_datetime(value: Any) -> Optional[datetime]:
    if isinstance(value, datetime):
        return value if value.tzinfo else value.replace(tzinfo=timezone.utc)
    return None


def _iso(value: Any) -> Optional[str]:
    moment = _as_datetime(value)
    return moment.isoformat().replace("+00:00", "Z") if moment else None


def _public_view(task_id: str, data: Dict[str, Any]) -> Dict[str, Any]:
    return {
        "taskId": task_id,
        "kind": data.get("kind"),
        "targetId": data.get("targetId"),
        "status": data.get("status", "queued"),
        "result": data.get("result") if data.get("status") == "completed" else None,
        "error": data.get("error") if data.get("status") == "failed" else None,
        "createdAt": _iso(data.get("createdAt")),
        "updatedAt": _iso(data.get("updatedAt")),
    }


def _expire_if_stale(task_id: str, data: Dict[str, Any]) -> Dict[str, Any]:
    if data.get("status") not in ACTIVE_STATUSES:
        return data
    started = _as_datetime(data.get("createdAt"))
    if started and _now() - started > JOB_STALE_AFTER:
        data = {
            **data,
            "status": "failed",
            "error": (
                "The AI task took too long and was stopped. "
                "Please try again."
            ),
            "updatedAt": _now(),
        }
        try:
            _collection().document(task_id).update(
                {"status": "failed", "error": data["error"], "updatedAt": data["updatedAt"]}
            )
        except Exception:  # pragma: no cover - best effort bookkeeping
            logger.exception("Could not mark stale AI task %s as failed", task_id)
    return data


def _run(task_id: str, runner: Callable[[str], Dict[str, Any]]) -> None:
    doc = _collection().document(task_id)
    try:
        doc.update({"status": "processing", "updatedAt": _now()})
        result = runner(task_id)
        doc.update({"status": "completed", "result": result, "error": None, "updatedAt": _now()})
    except (AIServiceError, AITaskError) as err:
        logger.warning("AI task %s failed: %s", task_id, err)
        doc.update({"status": "failed", "error": str(err), "updatedAt": _now()})
    except Exception:
        logger.exception("AI task %s crashed", task_id)
        doc.update(
            {
                "status": "failed",
                "error": "The AI task failed unexpectedly. Please try again.",
                "updatedAt": _now(),
            }
        )


def submit(
    kind: str,
    therapist_uid: str,
    target_id: str,
    runner: Callable[[str], Dict[str, Any]],
) -> str:
    """Record a job, start it in the background and return its ID."""
    if kind not in KINDS:
        raise ValueError(f"Unknown AI task kind: {kind}")

    task_id = uuid.uuid4().hex
    now = _now()
    _collection().document(task_id).set(
        {
            "kind": kind,
            "therapistUid": therapist_uid,
            "targetId": target_id,
            "status": "queued",
            "result": None,
            "error": None,
            "createdAt": now,
            "updatedAt": now,
        }
    )
    _executor.submit(_run, task_id, runner)
    return task_id


def get_for_owner(task_id: str, therapist_uid: str) -> Optional[Dict[str, Any]]:
    """Return a job's public view, or None if missing or owned by someone else."""
    snapshot = cast(Any, _collection().document(task_id).get())
    if not snapshot.exists:
        return None
    data = snapshot.to_dict() or {}
    if data.get("therapistUid") != therapist_uid:
        return None
    return _public_view(task_id, _expire_if_stale(task_id, data))


def latest_for_target(
    kind: str, target_id: str, therapist_uid: str
) -> Optional[Dict[str, Any]]:
    """Return the therapist's most recent job of this kind for an appointment or patient."""
    docs = _collection().where("targetId", "==", target_id).stream()
    latest: Optional[tuple[str, Dict[str, Any]]] = None
    for doc in docs:
        data = cast(Any, doc).to_dict() or {}
        if data.get("kind") != kind or data.get("therapistUid") != therapist_uid:
            continue
        created = _as_datetime(data.get("createdAt")) or datetime.min.replace(
            tzinfo=timezone.utc
        )
        if latest is None or created > (
            _as_datetime(latest[1].get("createdAt"))
            or datetime.min.replace(tzinfo=timezone.utc)
        ):
            latest = (cast(Any, doc).id, data)
    if latest is None:
        return None
    task_id, data = latest
    return _public_view(task_id, _expire_if_stale(task_id, data))
