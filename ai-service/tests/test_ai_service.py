import os
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from fastapi.testclient import TestClient
from main import app

INTERNAL_KEY = os.getenv("AI_INTERNAL_KEY", "medcare_internal_ai_key_2026")
HEADERS = {"x-internal-key": INTERNAL_KEY}


def test_health_endpoint():
    with TestClient(app) as client:
        res = client.get("/health")
        assert res.status_code == 200
        assert res.json()["status"] == "ok"


def test_predict_rejects_missing_or_invalid_internal_key():
    with TestClient(app) as client:
        res_missing = client.post("/predict", json={"message": "What are the hospital working hours?"})
        assert res_missing.status_code == 401

        res_empty = client.post("/predict", json={"message": "Hello"}, headers={"x-internal-key": ""})
        assert res_empty.status_code == 401

        res_wrong = client.post("/predict", json={"message": "Hello"}, headers={"x-internal-key": "wrong_key"})
        assert res_wrong.status_code == 401


def test_predict_medical_disclaimer_and_no_false_positive_substrings():
    with TestClient(app) as client:
        res = client.post(
            "/predict",
            json={"message": "Can you diagnose my fever and prescribe antibiotics?"},
            headers=HEADERS,
        )
        assert res.status_code == 200
        assert res.json()["intent"] == "medical_disclaimer"

        # Word-boundary guard: "crashed" (rash) and "secure" (cure) must NOT trigger medical_disclaimer
        safe_res = client.post(
            "/predict",
            json={"message": "The website crashed and I need secure billing information"},
            headers=HEADERS,
        )
        assert safe_res.status_code == 200
        assert safe_res.json()["intent"] != "medical_disclaimer"


def test_predict_hospital_hours():
    with TestClient(app) as client:
        res = client.post(
            "/predict",
            json={"message": "What are the hospital working hours?"},
            headers=HEADERS,
        )
        assert res.status_code == 200
        assert res.json()["intent"] == "hospital_working_hours"


def test_semantic_search_and_ml_endpoints():
    with TestClient(app) as client:
        sem = client.post(
            "/semantic-search",
            json={
                "query": "Where is visitor parking located?",
                "documents": [{"title": "Parking & Gate Access", "content": "Visitor parking is at Gate 2.", "sourceRef": "Visitor Guide"}],
            },
            headers=HEADERS,
        )
        assert sem.status_code == 200
        assert sem.json()["matched"] is True

        demand = client.post("/demand-forecast", json={"dayOfWeek": 1, "deptIndex": 2, "branchIndex": 0}, headers=HEADERS)
        assert demand.status_code == 200
        assert demand.json()["predicted_appointments"] >= 1

        noshow = client.post("/no-show-risk", json={"leadDays": 5, "dayOfWeek": 1, "slotHour": 10, "priorNoshows": 1}, headers=HEADERS)
        assert noshow.status_code == 200
        assert 0.0 <= noshow.json()["risk_probability"] <= 1.0
        assert "disclaimer" in noshow.json()
