import hmac
import json
import os
from contextlib import asynccontextmanager
from fastapi import FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from predict import EnterpriseAIService, METRICS_PATH

service: EnterpriseAIService | None = None
INTERNAL_KEY = os.getenv("AI_INTERNAL_KEY", "medcare_internal_ai_key_2026")
ALLOWED_ORIGINS = [
    origin.strip()
    for origin in os.getenv("AI_ALLOWED_ORIGINS", "http://localhost:5000,http://127.0.0.1:5000").split(",")
    if origin.strip()
]


@asynccontextmanager
async def lifespan(_app: FastAPI):
    global service
    try:
        service = EnterpriseAIService()
    except Exception as exc:
        print(f"Warning loading AI models: {exc}")
        service = None
    yield


app = FastAPI(
    title="MedCare Enterprise AI/ML Service",
    description="NLP Intent Classification, Semantic KB Retrieval, Doctor Ranking, Demand Forecasting & No-Show Analytics",
    version="2.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=ALLOWED_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type", "x-internal-key"],
)


def verify_internal_key(x_internal_key: str | None):
    if not x_internal_key or not hmac.compare_digest(x_internal_key, INTERNAL_KEY):
        raise HTTPException(status_code=401, detail="Invalid or missing internal service key")


class PredictRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=500)


class SemanticSearchRequest(BaseModel):
    query: str
    documents: list[dict]


class DoctorDiscoveryRequest(BaseModel):
    doctors: list[dict]
    maxFee: float | None = None


class DemandForecastRequest(BaseModel):
    dayOfWeek: int = Field(..., ge=0, le=6)
    deptIndex: int = Field(0, ge=0, le=20)
    branchIndex: int = Field(0, ge=0, le=10)


class NoShowRequest(BaseModel):
    leadDays: int = Field(3, ge=0)
    dayOfWeek: int = Field(1, ge=0, le=6)
    slotHour: int = Field(10, ge=0, le=23)
    priorNoshows: int = Field(0, ge=0)


@app.get("/health")
def health():
    return {"status": "ok" if service else "degraded", "service": "medcare-ai-service", "version": "2.0.0"}


@app.post("/predict")
def predict(payload: PredictRequest, x_internal_key: str | None = Header(default=None)):
    verify_internal_key(x_internal_key)
    if not service:
        raise HTTPException(status_code=503, detail="AI models not loaded. Run train_model.py.")
    return service.predict_intent(payload.message)


@app.post("/semantic-search")
def semantic_search(payload: SemanticSearchRequest, x_internal_key: str | None = Header(default=None)):
    verify_internal_key(x_internal_key)
    if not service:
        raise HTTPException(status_code=503, detail="AI models not loaded.")
    return service.semantic_search(payload.query, payload.documents)


@app.post("/doctor-discovery")
def doctor_discovery(payload: DoctorDiscoveryRequest, x_internal_key: str | None = Header(default=None)):
    verify_internal_key(x_internal_key)
    if not service:
        raise HTTPException(status_code=503, detail="AI models not loaded.")
    return {"ranked": service.rank_doctors(payload.doctors, payload.maxFee)}


@app.post("/demand-forecast")
def demand_forecast(payload: DemandForecastRequest, x_internal_key: str | None = Header(default=None)):
    verify_internal_key(x_internal_key)
    if not service:
        raise HTTPException(status_code=503, detail="AI models not loaded.")
    return service.forecast_demand(payload.dayOfWeek, payload.deptIndex, payload.branchIndex)


@app.post("/no-show-risk")
def noshow_risk(payload: NoShowRequest, x_internal_key: str | None = Header(default=None)):
    verify_internal_key(x_internal_key)
    if not service:
        raise HTTPException(status_code=503, detail="AI models not loaded.")
    return service.predict_noshow_risk(payload.leadDays, payload.dayOfWeek, payload.slotHour, payload.priorNoshows)


@app.get("/metrics")
def metrics():
    if not METRICS_PATH.exists():
        raise HTTPException(status_code=404, detail="Metrics not found. Run train_model.py.")
    with open(METRICS_PATH, "r", encoding="utf-8") as f:
        return json.load(f)
