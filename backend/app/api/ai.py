"""AI-powered operations API endpoints."""

from datetime import datetime, timezone
from io import BytesIO
from pathlib import Path
from typing import Any, Literal, Optional

from docx import Document
from fastapi import APIRouter, File, Form, Header, HTTPException, Query, UploadFile, status
from firebase_admin import auth as firebase_auth
from pydantic import BaseModel
from pypdf import PdfReader

from app import ai_jobs
from app.db import FirestoreDAO
from app.field_encryption import AI_NOTE_DOCUMENT_CONTEXT, FieldEncryptionError
from app.tasks import (
    run_extract_action_items,
    run_generate_progress_report,
    run_summarize_session_notes,
)
from app.api.security import require_verified_therapist

router = APIRouter(prefix="/api/ai", tags=["AI"])
db = FirestoreDAO()
MAX_NOTES_FILE_BYTES = 5 * 1024 * 1024
MAX_EXTRACTED_CHARACTERS = 50_000
SUPPORTED_NOTES_EXTENSIONS = {".txt", ".pdf", ".docx"}
NOTE_DOCUMENTS_COLLECTION = "ai_note_documents"
NotesPurpose = Literal["summarize", "actions"]
TaskKind = Literal["summarize", "action_items", "progress_report"]


class SummarizeNotesRequest(BaseModel):
    appointmentId: str
    content: str
    filename: Optional[str] = None


class ExtractItemsRequest(BaseModel):
    appointmentId: str
    content: str
    filename: Optional[str] = None


class NotesDocumentRequest(BaseModel):
    appointmentId: str
    purpose: NotesPurpose
    content: str
    filename: Optional[str] = None


class ProgressReportRequest(BaseModel):
    patientId: str


def verify_token(authorization: str = Header(...)):
    """Verify Firebase ID token"""
    try:
        if not authorization.startswith("Bearer "):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid authorization header",
            )
        token = authorization.split(" ")[1]
        decoded = firebase_auth.verify_id_token(token)
        require_verified_therapist(decoded)
        return decoded
    except HTTPException:
        raise
    except Exception as err:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail=f"Invalid token: {str(err)}",
        )


def _clean_extracted_text(text: str) -> str:
    lines = [line.strip() for line in text.replace("\x00", "").splitlines()]
    cleaned: list[str] = []
    previous_blank = False
    for line in lines:
        is_blank = not line
        if is_blank and previous_blank:
            continue
        cleaned.append(line)
        previous_blank = is_blank
    return "\n".join(cleaned).strip()


def extract_notes_text(filename: str, contents: bytes) -> str:
    """Extract plain text from a supported therapist notes document."""
    extension = Path(filename or "").suffix.lower()
    if extension not in SUPPORTED_NOTES_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported file type. Upload a TXT, PDF, or DOCX file.",
        )

    try:
        if extension == ".txt":
            text = contents.decode("utf-8-sig")
        elif extension == ".pdf":
            reader = PdfReader(BytesIO(contents))
            if reader.is_encrypted:
                raise ValueError("Password-protected PDFs are not supported")
            text = "\n\n".join(page.extract_text() or "" for page in reader.pages)
        else:
            document = Document(BytesIO(contents))
            blocks = [paragraph.text for paragraph in document.paragraphs]
            for table in document.tables:
                for row in table.rows:
                    blocks.append(" | ".join(cell.text for cell in row.cells))
            text = "\n".join(blocks)
    except (UnicodeDecodeError, ValueError, OSError, KeyError) as err:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Could not read {extension[1:].upper()} file: {str(err)}",
        ) from err
    except Exception as err:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="The uploaded document is invalid or corrupted.",
        ) from err

    cleaned = _clean_extracted_text(text)
    if not cleaned:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                "No readable text was found. Scanned PDFs must be converted with "
                "OCR before uploading."
            ),
        )
    if len(cleaned) > MAX_EXTRACTED_CHARACTERS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"The extracted notes exceed {MAX_EXTRACTED_CHARACTERS:,} "
                "characters. Upload a shorter document."
            ),
        )
    return cleaned


def _require_owned_appointment(appointment_id: str, therapist_uid: str) -> dict:
    appointment = db.get_appointment(appointment_id)
    if not appointment:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Appointment not found",
        )
    if appointment.get("therapistUid") != therapist_uid:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Appointment does not belong to you",
        )
    return appointment


def _require_patient_access(patient_id: str, therapist_uid: str) -> None:
    patient = db.get_patient(patient_id)
    if patient:
        if patient.get("therapistUid") != therapist_uid:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Patient does not belong to you",
            )
        return

    appointment_docs = db.db.collection("appointments").where(
        "patientId", "==", patient_id
    ).stream()
    has_therapist_appointment = any(
        (doc.to_dict() or {}).get("therapistUid") == therapist_uid
        for doc in appointment_docs
    )
    summary_docs = db.db.collection("clincal_summaries").where(
        "patientID", "==", patient_id
    ).stream()
    has_therapist_summary = any(
        (doc.to_dict() or {}).get("therapistID") == therapist_uid
        for doc in summary_docs
    )
    if not (has_therapist_appointment or has_therapist_summary):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Patient does not belong to you",
        )


def _validate_content(content: str) -> str:
    cleaned = (content or "").strip()
    if not cleaned:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Add session notes before running the AI task.",
        )
    if len(cleaned) > MAX_EXTRACTED_CHARACTERS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Notes exceed {MAX_EXTRACTED_CHARACTERS:,} characters. "
                "Shorten them and try again."
            ),
        )
    return cleaned


def _note_document_id(appointment_id: str, purpose: str) -> str:
    return f"{appointment_id}__{purpose}"


def _save_note_document(
    appointment_id: str,
    purpose: str,
    therapist_uid: str,
    content: str,
    filename: Optional[str],
) -> dict[str, Any]:
    """Persist the notes text (and source filename) for an appointment tab.

    Stored outside the appointment document because patients can read their
    own appointments under firestore.rules; this collection is Admin SDK only.
    """
    now = datetime.now(timezone.utc)
    encryption = db._patient_field_encryption
    db.db.collection(NOTE_DOCUMENTS_COLLECTION).document(
        _note_document_id(appointment_id, purpose)
    ).set(
        {
            "appointmentId": appointment_id,
            "purpose": purpose,
            "therapistUid": therapist_uid,
            "filename": (filename or "").strip() or None,
            "content": encryption.encrypt_notes(content, AI_NOTE_DOCUMENT_CONTEXT),
            "characterCount": len(content),
            "updatedAt": now,
        }
    )
    return {
        "appointmentId": appointment_id,
        "purpose": purpose,
        "filename": (filename or "").strip() or None,
        "content": content,
        "characterCount": len(content),
        "updatedAt": now.isoformat().replace("+00:00", "Z"),
    }


def _safe_save_note_document(*args: Any) -> None:
    try:
        _save_note_document(*args)
    except Exception:
        # Saving the draft must never block the AI task itself.
        import logging

        logging.getLogger(__name__).exception("Could not persist notes document")


@router.post("/extract-document")
async def extract_notes_document(
    file: UploadFile = File(...),
    authorization: str = Header(...),
    appointmentId: Optional[str] = Form(None),
    purpose: Optional[NotesPurpose] = Form(None),
):
    """Extract notes text for review, and save it for the appointment when given."""
    decoded = verify_token(authorization)
    therapist_uid = decoded.get("uid")
    if appointmentId:
        _require_owned_appointment(appointmentId, therapist_uid)

    if file.size and file.size > MAX_NOTES_FILE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="File too large (max 5 MB)",
        )

    contents = await file.read()
    if len(contents) > MAX_NOTES_FILE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="File too large (max 5 MB)",
        )

    filename = file.filename or "notes.txt"
    content = extract_notes_text(filename, contents)
    saved = False
    if appointmentId and purpose:
        try:
            _save_note_document(appointmentId, purpose, therapist_uid, content, filename)
            saved = True
        except Exception:
            saved = False
    return {
        "status": "success",
        "filename": filename,
        "content": content,
        "characterCount": len(content),
        "saved": saved,
    }


@router.get("/notes-document/{appointment_id}")
async def get_notes_document(
    appointment_id: str,
    purpose: NotesPurpose = Query(...),
    authorization: str = Header(...),
):
    """Return the saved notes for an appointment tab, or null when none exist."""
    decoded = verify_token(authorization)
    therapist_uid = decoded.get("uid")
    _require_owned_appointment(appointment_id, therapist_uid)

    snapshot = db.db.collection(NOTE_DOCUMENTS_COLLECTION).document(
        _note_document_id(appointment_id, purpose)
    ).get()
    if not snapshot.exists:
        return {"document": None}
    data = snapshot.to_dict() or {}
    if data.get("therapistUid") != therapist_uid:
        return {"document": None}
    try:
        content = db._patient_field_encryption.decrypt_notes(
            data.get("content") or "", AI_NOTE_DOCUMENT_CONTEXT
        )
    except FieldEncryptionError:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Saved notes could not be decrypted on the server.",
        )
    updated_at = data.get("updatedAt")
    return {
        "document": {
            "appointmentId": appointment_id,
            "purpose": purpose,
            "filename": data.get("filename"),
            "content": content,
            "characterCount": data.get("characterCount") or len(str(content)),
            "updatedAt": updated_at.isoformat() if isinstance(updated_at, datetime) else None,
        }
    }


@router.put("/notes-document")
async def put_notes_document(
    request: NotesDocumentRequest,
    authorization: str = Header(...),
):
    """Save edited or pasted notes for an appointment tab."""
    decoded = verify_token(authorization)
    therapist_uid = decoded.get("uid")
    _require_owned_appointment(request.appointmentId, therapist_uid)
    if len(request.content) > MAX_EXTRACTED_CHARACTERS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Notes exceed {MAX_EXTRACTED_CHARACTERS:,} characters.",
        )
    try:
        document = _save_note_document(
            request.appointmentId,
            request.purpose,
            therapist_uid,
            request.content,
            request.filename,
        )
    except Exception as err:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Could not save the notes. Please try again.",
        ) from err
    return {"document": document}


def _queue(kind: str, therapist_uid: str, target_id: str, runner) -> dict:
    try:
        task_id = ai_jobs.submit(kind, therapist_uid, target_id, runner)
    except Exception as err:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Could not start the AI task. Please try again shortly.",
        ) from err
    return {"status": "queued", "taskId": task_id}


@router.post("/summarize")
async def submit_summarize_task(
    request: SummarizeNotesRequest,
    authorization: str = Header(...),
):
    """Start a background summarization job and return its task ID."""
    decoded = verify_token(authorization)
    therapist_uid = decoded.get("uid")
    _require_owned_appointment(request.appointmentId, therapist_uid)
    content = _validate_content(request.content)
    _safe_save_note_document(
        request.appointmentId, "summarize", therapist_uid, content, request.filename
    )
    appointment_id = request.appointmentId
    result = _queue(
        "summarize",
        therapist_uid,
        appointment_id,
        lambda task_id: run_summarize_session_notes(appointment_id, content, task_id),
    )
    return {**result, "message": "Summarization task queued"}


@router.post("/extract-items")
async def submit_extract_items(
    request: ExtractItemsRequest,
    authorization: str = Header(...),
):
    """Start a background action-item extraction job."""
    decoded = verify_token(authorization)
    therapist_uid = decoded.get("uid")
    _require_owned_appointment(request.appointmentId, therapist_uid)
    content = _validate_content(request.content)
    _safe_save_note_document(
        request.appointmentId, "actions", therapist_uid, content, request.filename
    )
    appointment_id = request.appointmentId
    result = _queue(
        "action_items",
        therapist_uid,
        appointment_id,
        lambda task_id: run_extract_action_items(appointment_id, content, task_id),
    )
    return {**result, "message": "Action items extraction task queued"}


@router.post("/progress-report")
async def submit_progress_report(
    request: ProgressReportRequest,
    authorization: str = Header(...),
):
    """Start a background progress-report job for a patient."""
    decoded = verify_token(authorization)
    therapist_uid = decoded.get("uid")
    _require_patient_access(request.patientId, therapist_uid)
    patient_id = request.patientId
    result = _queue(
        "progress_report",
        therapist_uid,
        patient_id,
        lambda task_id: run_generate_progress_report(patient_id, therapist_uid, task_id),
    )
    return {**result, "message": "Progress report generation task queued"}


@router.get("/tasks/latest")
async def get_latest_task(
    kind: TaskKind = Query(...),
    targetId: str = Query(...),
    authorization: str = Header(...),
):
    """Return the most recent job for an appointment or patient, so a refreshed
    page can resume a running task or show the last result."""
    decoded = verify_token(authorization)
    therapist_uid = decoded.get("uid")
    try:
        task = ai_jobs.latest_for_target(kind, targetId, therapist_uid)
    except Exception as err:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Could not load the latest AI task.",
        ) from err
    return {"task": task}


@router.get("/task-status/{task_id}")
async def get_task_status(
    task_id: str,
    authorization: str = Header(...),
):
    """Return status, result or error for one of the therapist's AI jobs."""
    decoded = verify_token(authorization)
    therapist_uid = decoded.get("uid")
    try:
        task = ai_jobs.get_for_owner(task_id, therapist_uid)
    except Exception as err:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Could not read the AI task status.",
        ) from err
    if task is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="AI task not found. It may have expired; please run it again.",
        )
    return task
