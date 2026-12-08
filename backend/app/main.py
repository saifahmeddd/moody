import os
from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from google.api_core import exceptions as google_exceptions
from app.firebase import get_firebase_app
from app.api.security import QUOTA_EXCEEDED_DETAIL, invalidate_access_cache
from app.api import health, auth, patients, appointments, services, mood, notes, alerts, notifications, uploads, ai

app = FastAPI(title="Moody Therapist Portal API")

# Setup CORS — set CORS_ORIGINS env var in production (comma-separated URLs)
_cors_origins = os.getenv("CORS_ORIGINS", "http://localhost:3000")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip() for origin in _cors_origins.split(",") if origin.strip()],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Initialize Firebase Admin
get_firebase_app()


@app.exception_handler(google_exceptions.ResourceExhausted)
async def firestore_quota_exceeded(_request: Request, _err: google_exceptions.ResourceExhausted):
    """Report an exhausted Firestore quota plainly instead of as a server crash."""
    return JSONResponse(status_code=503, content={"detail": QUOTA_EXCEEDED_DETAIL})


@app.middleware("http")
async def refresh_access_cache_after_account_changes(request: Request, call_next):
    """Account and access changes go through /api/auth; drop cached access checks."""
    response = await call_next(request)
    if request.method not in {"GET", "HEAD", "OPTIONS"} and request.url.path.startswith("/api/auth"):
        invalidate_access_cache()
    return response

uploads_dir = os.path.abspath(os.getenv("LOCAL_UPLOADS_DIR", "./uploads"))
os.makedirs(uploads_dir, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=uploads_dir), name="uploads")

app.include_router(health.router, tags=["Health"])
app.include_router(auth.router, tags=["Auth"])
app.include_router(patients.router, tags=["Patients"])
app.include_router(appointments.router, tags=["Appointments"])
app.include_router(services.router, tags=["Services"])
app.include_router(mood.router, tags=["Mood"])
app.include_router(notes.router, tags=["Clinical Notes"])
app.include_router(alerts.router, tags=["Risk Alerts"])
app.include_router(notifications.router, tags=["Notifications"])
app.include_router(uploads.router, tags=["File Uploads"])
app.include_router(ai.router, tags=["AI Operations"])


@app.get("/health")
async def health():
    return {"status": "ok"}


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("app.main:app", host="0.0.0.0", port=8000, reload=True)
