"""
Celery tasks for background processing
Handles AI operations, transcription, summarization, etc.
"""

from celery import Celery
from typing import Optional
import logging
from datetime import datetime

from app.config import settings
from app.ai import gemini_client
from app.db import FirestoreDAO

logger = logging.getLogger(__name__)

# Initialize Celery app
celery_app = Celery(
    "moody_therapist",
    broker=settings.celery_broker_url,
    backend=settings.celery_result_backend,
)

celery_app.conf.update(
    task_serializer="json",
    accept_content=["json"],
    result_serializer="json",
    timezone="UTC",
    enable_utc=True,
)

db = FirestoreDAO()


class AITaskError(RuntimeError):
    """A task failed for a reason the therapist should see."""


def run_summarize_session_notes(appointment_id: str, content: str, task_id: str):
    """Summarize session notes and persist the result on the appointment."""
    logger.info("Summarizing notes for appointment %s", appointment_id)
    summary = gemini_client.summarize_text(content)
    if not summary:
        raise AITaskError("The AI returned an empty summary. Try again.")

    generated_at = datetime.utcnow()
    db.update_appointment(
        appointment_id,
        {
            "sessionSummary": summary,
            "summarizedAt": generated_at,
            "generatedAt": generated_at,
        },
    )
    db.save_ai_clinical_summary(appointment_id, summary, generated_at, task_id)
    logger.info("Summary stored for appointment %s", appointment_id)
    return {
        "status": "completed",
        "appointmentId": appointment_id,
        "summary": summary,
        "generatedAt": f"{generated_at.isoformat()}Z",
    }


def run_extract_action_items(appointment_id: str, content: str, task_id: str = ""):
    """Extract action items and persist them on the appointment."""
    logger.info("Extracting action items for appointment %s", appointment_id)
    action_items = gemini_client.extract_action_items(content)
    if not action_items:
        raise AITaskError(
            "The AI response could not be turned into action items. Try again."
        )

    db.update_appointment(
        appointment_id,
        {
            "actionItems": action_items,
            "actionItemsExtractedAt": datetime.utcnow(),
        },
    )
    logger.info("Action items stored for appointment %s", appointment_id)
    return {
        "status": "completed",
        "appointmentId": appointment_id,
        "actionItems": action_items,
    }


def run_generate_progress_report(patient_id: str, therapist_uid: str, task_id: str = ""):
    """Generate a progress report from the patient's records and persist it."""
    logger.info("Generating progress report for patient %s", patient_id)

    sources = db.get_progress_report_sources(patient_id)
    if not any(sources.values()):
        logger.warning("No records found for patient %s", patient_id)
        return {"status": "no_data", "patientId": patient_id}

    patient = db.get_patient(patient_id) or {}
    patient_name = " ".join(
        part for part in [patient.get("firstName"), patient.get("lastName")] if part
    ).strip()
    patient_name = (
        patient_name
        or str(patient.get("name") or "").strip()
        or str(patient.get("email") or "").strip()
        or "Patient"
    )
    source_counts = {
        source_name: len(records) for source_name, records in sources.items()
    }
    populated_sources = sum(1 for count in source_counts.values() if count > 0)
    total_records = sum(source_counts.values())
    data_quality = (
        "sufficient" if populated_sources >= 2 and total_records >= 5 else "limited"
    )
    key_sessions = [
        {"source": source_name, "records": records}
        for source_name, records in sources.items()
        if records
    ]
    report = gemini_client.prepare_progress_report(
        patient_name, total_records, key_sessions
    )
    if not report:
        raise AITaskError(
            "The AI did not return a complete progress report. Try again."
        )

    if patient:
        db.db.collection("patients").document(patient_id).update(
            {
                "lastProgressReport": report,
                "progressReportGeneratedAt": datetime.utcnow(),
            }
        )
    logger.info("Progress report stored for patient %s", patient_id)
    return {
        "status": "completed",
        "patientId": patient_id,
        "progressReport": report,
        "dataCoverage": source_counts,
        "dataQuality": data_quality,
    }


# Celery wrappers kept for docker-compose workers. The API now runs these jobs
# in-process (see app/ai_jobs.py), so no long retry back-off is used here.
@celery_app.task(bind=True)
def summarize_session_notes(self, appointment_id: str, content: str):
    return run_summarize_session_notes(appointment_id, content, self.request.id)


@celery_app.task(bind=True)
def extract_action_items(self, appointment_id: str, content: str):
    return run_extract_action_items(appointment_id, content, self.request.id)


@celery_app.task(bind=True)
def generate_progress_report(self, patient_id: str, therapist_uid: str):
    return run_generate_progress_report(patient_id, therapist_uid, self.request.id)
