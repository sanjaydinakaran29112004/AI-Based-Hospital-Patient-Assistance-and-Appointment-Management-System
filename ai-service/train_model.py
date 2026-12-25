import json
from datetime import datetime, timezone
from pathlib import Path
import joblib
import numpy as np
from sklearn.ensemble import GradientBoostingRegressor, RandomForestClassifier
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    classification_report,
    confusion_matrix,
    f1_score,
    mean_absolute_error,
    precision_score,
    r2_score,
    recall_score,
    roc_auc_score,
    root_mean_squared_error,
)
from sklearn.model_selection import train_test_split

from preprocessing import preprocess_text

BASE_DIR = Path(__file__).resolve().parent
DATASET_PATH = BASE_DIR / "dataset" / "intents.json"
MODELS_DIR = BASE_DIR / "models"


def train_intent_classifier():
    with open(DATASET_PATH, "r", encoding="utf-8") as f:
        data = json.load(f)

    texts, labels = [], []
    for intent in data["intents"]:
        for pattern in intent["patterns"]:
            texts.append(preprocess_text(pattern))
            labels.append(intent["tag"])

    X_train_raw, X_test_raw, y_train, y_test = train_test_split(
        texts, labels, test_size=0.25, random_state=42, stratify=labels
    )

    vectorizer = TfidfVectorizer(ngram_range=(1, 2), max_features=3000, sublinear_tf=True)
    X_train = vectorizer.fit_transform(X_train_raw)
    X_test = vectorizer.transform(X_test_raw)

    model = LogisticRegression(C=6.0, max_iter=1000, random_state=42)
    model.fit(X_train, y_train)
    y_pred = model.predict(X_test)
    unique_labels = sorted(list(set(labels)))

    joblib.dump(model, MODELS_DIR / "intent_model.joblib")
    joblib.dump(vectorizer, MODELS_DIR / "vectorizer.joblib")

    return {
        "model_version": "2.0.0",
        "dataset_version": data.get("dataset_version", "2.0.0"),
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "dataset_size": len(texts),
        "train_size": len(X_train_raw),
        "test_size": len(X_test_raw),
        "num_intents": len(unique_labels),
        "labels": unique_labels,
        "accuracy": round(float(accuracy_score(y_test, y_pred)), 4),
        "precision_weighted": round(float(precision_score(y_test, y_pred, average="weighted", zero_division=0)), 4),
        "recall_weighted": round(float(recall_score(y_test, y_pred, average="weighted", zero_division=0)), 4),
        "f1_weighted": round(float(f1_score(y_test, y_pred, average="weighted", zero_division=0)), 4),
        "confusion_matrix": confusion_matrix(y_test, y_pred, labels=unique_labels).tolist(),
        "classification_report": classification_report(y_test, y_pred, zero_division=0, output_dict=True),
    }


def train_demand_forecasting_baseline():
    """Baseline operational demand regression on clearly labelled synthetic daily clinic data."""
    rng = np.random.default_rng(42)
    n = 400
    day_of_week = rng.integers(0, 7, size=n)
    dept_idx = rng.integers(0, 10, size=n)
    branch_idx = rng.integers(0, 3, size=n)
    is_weekend = (day_of_week >= 5).astype(int)

    demand = (
        18
        + (dept_idx % 4) * 3
        + (2 - branch_idx) * 4
        - is_weekend * 7
        + rng.normal(0, 2.2, size=n)
    ).clip(3, 50)

    X = np.column_stack([day_of_week, dept_idx, branch_idx, is_weekend])
    X_train, X_test, y_train, y_test = train_test_split(X, demand, test_size=0.2, random_state=42)

    reg = GradientBoostingRegressor(random_state=42)
    reg.fit(X_train, y_train)
    preds = reg.predict(X_test)
    joblib.dump(reg, MODELS_DIR / "demand_model.joblib")

    return {
        "model_type": "GradientBoostingRegressor (Synthetic Operational Data)",
        "mae": round(float(mean_absolute_error(y_test, preds)), 4),
        "rmse": round(float(root_mean_squared_error(y_test, preds)), 4),
        "r2": round(float(r2_score(y_test, preds)), 4),
    }


def train_noshow_experimental_model():
    """Experimental shadow-mode classifier on synthetic de-identified scheduling features."""
    rng = np.random.default_rng(42)
    n = 500
    lead_days = rng.integers(0, 30, size=n)
    day_of_week = rng.integers(0, 7, size=n)
    slot_hour = rng.integers(9, 18, size=n)
    prior_noshows = rng.integers(0, 4, size=n)

    prob = 1 / (1 + np.exp(-(-2.2 + 0.05 * lead_days + 0.7 * prior_noshows + 0.1 * (day_of_week == 0))))
    y = (rng.random(n) < prob).astype(int)

    X = np.column_stack([lead_days, day_of_week, slot_hour, prior_noshows])
    X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42, stratify=y)

    clf = RandomForestClassifier(n_estimators=80, random_state=42)
    clf.fit(X_train, y_train)
    preds = clf.predict(X_test)
    probs = clf.predict_proba(X_test)[:, 1]
    joblib.dump(clf, MODELS_DIR / "noshow_model.joblib")

    return {
        "mode": "experimental_shadow_only",
        "accuracy": round(float(accuracy_score(y_test, preds)), 4),
        "precision": round(float(precision_score(y_test, preds, zero_division=0)), 4),
        "recall": round(float(recall_score(y_test, preds, zero_division=0)), 4),
        "f1": round(float(f1_score(y_test, preds, zero_division=0)), 4),
        "roc_auc": round(float(roc_auc_score(y_test, probs)), 4),
    }


def train_all():
    MODELS_DIR.mkdir(parents=True, exist_ok=True)
    intent_metrics = train_intent_classifier()
    demand_metrics = train_demand_forecasting_baseline()
    noshow_metrics = train_noshow_experimental_model()

    combined = {
        "intent_classifier": intent_metrics,
        "demand_forecasting": demand_metrics,
        "noshow_analytics": noshow_metrics,
    }
    with open(MODELS_DIR / "metrics.json", "w", encoding="utf-8") as f:
        json.dump(combined, f, indent=2)

    print("=== Enterprise AI/ML Training Complete ===")
    print(f"Intent Classifier Accuracy : {intent_metrics['accuracy']} (F1: {intent_metrics['f1_weighted']})")
    print(f"Demand Forecast MAE        : {demand_metrics['mae']} (R2: {demand_metrics['r2']})")
    print(f"No-Show Shadow ROC-AUC     : {noshow_metrics['roc_auc']}")


if __name__ == "__main__":
    train_all()
