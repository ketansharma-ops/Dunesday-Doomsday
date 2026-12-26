"""Database seeding for detection rules, model metadata, and default virtual devices."""
from sqlalchemy.orm import Session

from backend.app.ml.engine import detection_engine
from backend.app.ml.rules import DEFAULT_RULES, FEATURE_NAMES
from backend.app.ml.trainer import train_all_models
from backend.app.models.entities import (
    DetectionRule,
    ModelMetadata,
    ModelMetric,
)


def seed_rules(db: Session) -> None:
    existing = {r.rule_id for r in db.query(DetectionRule).all()}
    for item in DEFAULT_RULES:
        if item["rule_id"] not in existing:
            db.add(DetectionRule(**item))
    db.commit()
    sync_engine_rules(db)


def sync_engine_rules(db: Session) -> None:
    rows = db.query(DetectionRule).all()
    detection_engine.set_rules(
        [
            {
                "rule_id": r.rule_id,
                "name": r.name,
                "description": r.description,
                "category": r.category,
                "severity": r.severity,
                "metric": r.metric,
                "operator": r.operator,
                "threshold": r.threshold,
                "enabled": r.enabled,
                "explanation_template": r.explanation_template,
            }
            for r in rows
        ]
    )


def ensure_model_registry(db: Session) -> None:
    specs = [
        {
            "model_key": "random_forest",
            "model_name": "Random Forest Classifier",
            "model_type": "Supervised Multi-Class (Scikit-learn)",
            "feature_names": FEATURE_NAMES,
        },
        {
            "model_key": "isolation_forest",
            "model_name": "Isolation Forest Anomaly Detector",
            "model_type": "Unsupervised Anomaly Detection (Scikit-learn)",
            "feature_names": FEATURE_NAMES,
        },
    ]
    for s in specs:
        row = db.query(ModelMetadata).filter(ModelMetadata.model_key == s["model_key"]).first()
        if not row:
            db.add(
                ModelMetadata(
                    model_key=s["model_key"],
                    model_name=s["model_name"],
                    model_type=s["model_type"],
                    status="not_trained",
                    version="1.0.0",
                    feature_names=s["feature_names"],
                )
            )
    db.commit()


def run_training_and_persist(db: Session, dataset_path: str | None = None, sample_count: int = 2400) -> dict:
    ensure_model_registry(db)
    results = train_all_models(dataset_path=dataset_path, sample_count=sample_count)
    trained_at = results["trained_at"]

    for key in ("random_forest", "isolation_forest"):
        info = results[key]
        meta = db.query(ModelMetadata).filter(ModelMetadata.model_key == key).first()
        if meta:
            meta.status = "trained"
            meta.dataset_name = results["dataset_name"]
            meta.dataset_samples = results["dataset_samples"]
            meta.feature_names = FEATURE_NAMES
            meta.classes = info["classes"]
            meta.artifact_path = info["artifact_path"]
            meta.hyperparameters = info["hyperparameters"]
            meta.trained_at = trained_at
            db.add(
                ModelMetric(
                    model_id=meta.id,
                    accuracy=info["accuracy"],
                    precision=info["precision"],
                    recall=info["recall"],
                    f1_score=info["f1_score"],
                    false_positive_rate=info["false_positive_rate"],
                    avg_latency_ms=info["avg_latency_ms"],
                    confusion_matrix=info["confusion_matrix"],
                    class_report=info["class_report"],
                    classification_dist=info["classification_dist"],
                    notes=info["notes"],
                    evaluated_at=trained_at,
                )
            )
    db.commit()
    detection_engine.load_models()
    return results
