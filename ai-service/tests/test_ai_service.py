import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from fastapi.testclient import TestClient
from main import app


def test_health_endpoint():
    with TestClient(app) as client:
        res = client.get("/health")
        assert res.status_code == 200
        assert res.json()["status"] == "ok"


def test_predict_medical_disclaimer():
    with TestClient(app) as client:
        res = client.post("/predict", json={"message": "Can you diagnose my fever and prescribe antibiotics?"})
        assert res.status_code == 200
        data = res.json()
        assert data["intent"] == "medical_disclaimer"
        assert data["is_medical_disclaimer"] is True


def test_predict_hospital_hours():
    with TestClient(app) as client:
        res = client.post("/predict", json={"message": "What are the hospital working hours?"})
        assert res.status_code == 200
        assert res.json()["intent"] == "hospital_working_hours"
