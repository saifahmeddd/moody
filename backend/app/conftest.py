import os

import pytest
from fastapi import HTTPException
from fastapi.testclient import TestClient

os.environ["FIREBASE_CREDENTIALS_PATH"] = "/missing/pytest-firebase-adminsdk.json"
os.environ["FIREBASE_CREDENTIALS_JSON"] = ""

from app import firebase

firebase.get_firebase_app = lambda: None
firebase.get_db_client = lambda: None

from app.api import alerts, appointments, mood, notifications, patients, services
from app.db import FirestoreDAO
from app.main import app

ROUTER_MODULES = (
    patients,
    appointments,
    services,
    alerts,
    notifications,
    mood,
)


@pytest.fixture(autouse=True)
def isolate_firebase_and_database(monkeypatch):
    def verify_token(authorization: str):
        if authorization == "Bearer invalid-token":
            raise HTTPException(status_code=401, detail="Invalid token")
        return {"uid": "test-therapist", "role": "therapist", "verified": True}

    for router_module in ROUTER_MODULES:
        monkeypatch.setattr(router_module, "verify_token", verify_token)
        database = FirestoreDAO.__new__(FirestoreDAO)
        database.db = None
        monkeypatch.setattr(router_module, "db", database)

    monkeypatch.setattr(notifications, "get_db_client", lambda: None)


@pytest.fixture
def client():
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture
def auth_header():
    return {"Authorization": "Bearer test-token"}
