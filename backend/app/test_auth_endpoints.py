import pytest


POST_CASES = [
    ("/api/patients/", {"firstName": "Aisha", "lastName": "Khan", "email": "aisha@example.com"}),
    (
        "/api/appointments/",
        {
            "patientId": "patient-1",
            "scheduledAt": "2026-12-01T10:00:00",
            "duration": 50,
            "type": "individual",
        },
    ),
    (
        "/api/appointments/appointment-1/confirm",
        None,
    ),
    (
        "/api/appointments/appointment-1/cancel",
        None,
    ),
    (
        "/api/services/",
        {"name": "Consultation", "description": "Initial consultation", "duration": 50, "price": 100},
    ),
    (
        "/api/alerts/",
        {
            "patientId": "patient-1",
            "title": "Check in",
            "description": "Manual follow-up",
            "riskLevel": "high",
        },
    ),
    ("/api/alerts/alert-1/acknowledge", None),
    (
        "/api/mood/entries",
        {
            "patientId": "patient-1",
            "moodScore": 6,
            "emotionalState": "steady",
        },
    ),
]

GET_CASES = [
    "/api/patients/",
    "/api/patients/patient-1",
    "/api/patients/patient-1/mobile-activity",
    "/api/appointments/",
    "/api/appointments/appointment-1",
    "/api/services/",
    "/api/alerts/",
    "/api/notifications/",
    "/api/mood/entries/patient-1",
]


@pytest.mark.parametrize("path", GET_CASES)
def test_protected_get_rejects_missing_authorization(client, path):
    # FastAPI returns 422 because the required Header(...) value is absent.
    response = client.get(path)

    assert response.status_code == 422


@pytest.mark.parametrize("path", GET_CASES)
def test_protected_get_rejects_invalid_token(client, auth_header, path):
    response = client.get(
        path,
        headers={"Authorization": "Bearer invalid-token"},
    )

    assert response.status_code == 401


@pytest.mark.parametrize(("path", "payload"), POST_CASES)
def test_protected_post_rejects_missing_authorization(client, path, payload):
    if payload is None:
        response = client.post(path)
    else:
        response = client.post(path, json=payload)

    # FastAPI returns 422 because the required Header(...) value is absent.
    assert response.status_code == 422


@pytest.mark.parametrize(("path", "payload"), POST_CASES)
def test_protected_post_rejects_invalid_token(
    client, path, payload
):
    headers = {"Authorization": "Bearer invalid-token"}
    if payload is None:
        response = client.post(path, headers=headers)
    else:
        response = client.post(path, json=payload, headers=headers)

    assert response.status_code == 401
