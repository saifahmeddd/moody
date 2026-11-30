from unittest.mock import Mock

def test_patient_list_returns_server_error_when_database_call_raises(
    client, auth_header, monkeypatch
):
    from app.api import patients

    monkeypatch.setattr(patients.db, "db", object())
    monkeypatch.setattr(
        patients.db,
        "get_patients_for_therapist",
        Mock(side_effect=RuntimeError("database offline")),
    )

    response = client.get("/api/patients/", headers=auth_header)

    assert response.status_code == 500
    assert "Failed to fetch patients" in response.json()["detail"]
    assert response.json() != {"patients": []}


def test_alert_list_returns_server_error_when_database_call_raises(
    client, auth_header, monkeypatch
):
    from app.api import alerts

    monkeypatch.setattr(
        alerts.db,
        "get_risk_alerts_for_therapist",
        Mock(side_effect=RuntimeError("database offline")),
    )

    response = client.get("/api/alerts/", headers=auth_header)

    assert response.status_code == 500
    assert "Failed to fetch alerts" in response.json()["detail"]


def test_patient_list_reports_missing_database(client, auth_header, monkeypatch):
    from app.api import patients

    get_patients = Mock()
    monkeypatch.setattr(patients.db, "get_patients_for_therapist", get_patients)

    response = client.get("/api/patients/", headers=auth_header)

    assert response.status_code == 503
    assert response.json()["detail"] == "Firestore is not configured on the backend."
    get_patients.assert_not_called()
