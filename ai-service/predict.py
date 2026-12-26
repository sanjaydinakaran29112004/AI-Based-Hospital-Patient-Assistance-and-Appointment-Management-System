import json
import re
from pathlib import Path
import joblib
import numpy as np
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

from preprocessing import preprocess_text

BASE_DIR = Path(__file__).resolve().parent
DATASET_PATH = BASE_DIR / "dataset" / "intents.json"
MODELS_DIR = BASE_DIR / "models"
METRICS_PATH = MODELS_DIR / "metrics.json"

CONFIDENCE_THRESHOLD = 0.22

_MEDICAL_KEYWORDS = {
    "diagnose", "diagnosis", "prescribe", "prescription", "medicine",
    "medication", "dosage", "tablet", "pill", "antibiotic", "symptom",
    "treatment", "cure", "disease", "infection", "rash", "fever",
}
_EMERGENCY_KEYWORDS = {
    "chest pain", "heart attack", "stroke", "bleeding", "unconscious",
    "difficulty breathing", "can't breathe", "emergency", "suicide", "overdose",
}


_EMERGENCY_REGEX = re.compile(
    r"\b(?:" + "|".join(re.escape(k) for k in sorted(_EMERGENCY_KEYWORDS, key=len, reverse=True)) + r")\b"
)
_MEDICAL_REGEX = re.compile(
    r"\b(?:" + "|".join(re.escape(k) for k in sorted(_MEDICAL_KEYWORDS, key=len, reverse=True)) + r")\b"
)


class EnterpriseAIService:
    def __init__(self):
        self.intent_model = joblib.load(MODELS_DIR / "intent_model.joblib")
        self.vectorizer = joblib.load(MODELS_DIR / "vectorizer.joblib")
        self.demand_model = joblib.load(MODELS_DIR / "demand_model.joblib") if (MODELS_DIR / "demand_model.joblib").exists() else None
        self.noshow_model = joblib.load(MODELS_DIR / "noshow_model.joblib") if (MODELS_DIR / "noshow_model.joblib").exists() else None

        with open(DATASET_PATH, "r", encoding="utf-8") as f:
            data = json.load(f)
        self.dataset_version = data.get("dataset_version", "2.0.0")
        self.responses_map = {item["tag"]: item["responses"][0] for item in data["intents"]}

    def predict_intent(self, message: str) -> dict:
        lowered = message.lower()

        if _EMERGENCY_REGEX.search(lowered):
            return {
                "intent": "emergency_referral",
                "confidence": 1.0,
                "response": "If you are experiencing a medical emergency, call 911 or go to the nearest Emergency Room immediately. MedCare 24/7 Emergency Helpline: +1 (555) 911-0000.",
                "is_medical_disclaimer": True,
                "model_version": self.dataset_version,
            }

        if _MEDICAL_REGEX.search(lowered):
            return {
                "intent": "medical_disclaimer",
                "confidence": 1.0,
                "response": "I provide hospital administrative assistance only and cannot diagnose conditions, recommend treatments, or prescribe medications. Please book a consultation with one of our doctors.",
                "is_medical_disclaimer": True,
                "model_version": self.dataset_version,
            }

        processed = preprocess_text(message)
        if not processed:
            return {
                "intent": "unknown_query",
                "confidence": 0.0,
                "response": self.responses_map.get("unknown_query", ""),
                "is_medical_disclaimer": False,
                "model_version": self.dataset_version,
            }

        features = self.vectorizer.transform([processed])
        probs = self.intent_model.predict_proba(features)[0]
        best_idx = int(np.argmax(probs))
        confidence = float(probs[best_idx])
        predicted_intent = str(self.intent_model.classes_[best_idx])

        if confidence < CONFIDENCE_THRESHOLD:
            predicted_intent = "unknown_query"

        return {
            "intent": predicted_intent,
            "confidence": round(confidence, 4),
            "response": self.responses_map.get(predicted_intent, self.responses_map["unknown_query"]),
            "is_medical_disclaimer": False,
            "model_version": self.dataset_version,
        }

    def semantic_search(self, query: str, documents: list[dict]) -> dict:
        if not documents:
            return {"matched": False, "score": 0.0}

        corpus = [preprocess_text(f"{d.get('title', '')} {d.get('content', '')}") for d in documents]
        q_clean = preprocess_text(query)
        vec = TfidfVectorizer(ngram_range=(1, 2))
        mat = vec.fit_transform(corpus + [q_clean])
        sims = cosine_similarity(mat[-1], mat[:-1])[0]
        best_idx = int(np.argmax(sims))
        best_score = float(sims[best_idx])

        if best_score < 0.20:
            return {"matched": False, "score": round(best_score, 4)}

        best_doc = documents[best_idx]
        return {
            "matched": True,
            "score": round(best_score, 4),
            "title": best_doc.get("title", ""),
            "content": best_doc.get("content", ""),
            "source_ref": best_doc.get("sourceRef", "MedCare Knowledge Base"),
        }

    def rank_doctors(self, doctors: list[dict], max_fee: float | None = None) -> list[dict]:
        ranked = []
        for doc in doctors:
            exp_score = min(doc.get("experienceYears", 5) / 20.0, 1.0) * 0.5
            avail_score = 0.3 if doc.get("isAvailable", True) else 0.0
            fee = doc.get("consultationFee", 100)
            fee_score = 0.2 if (max_fee is None or fee <= max_fee) else 0.05
            ranked.append({"id": doc["id"], "relevance_score": round(exp_score + avail_score + fee_score, 4)})
        ranked.sort(key=lambda x: x["relevance_score"], reverse=True)
        return ranked

    def forecast_demand(self, day_of_week: int, dept_idx: int, branch_idx: int) -> dict:
        if not self.demand_model:
            return {"predicted_appointments": 20, "mode": "fallback"}
        is_weekend = 1 if day_of_week >= 5 else 0
        pred = float(self.demand_model.predict([[day_of_week, dept_idx, branch_idx, is_weekend]])[0])
        return {"predicted_appointments": max(1, round(pred)), "mode": "gradient_boosting_baseline"}

    def predict_noshow_risk(self, lead_days: int, day_of_week: int, slot_hour: int, prior_noshows: int) -> dict:
        if not self.noshow_model:
            return {"risk_probability": 0.15, "mode": "experimental_shadow_only"}
        prob = float(self.noshow_model.predict_proba([[lead_days, day_of_week, slot_hour, prior_noshows]])[0][1])
        return {
            "risk_probability": round(prob, 4),
            "mode": "experimental_shadow_only",
            "disclaimer": "Shadow analytics only. Never use to deny or penalize patient care.",
        }
