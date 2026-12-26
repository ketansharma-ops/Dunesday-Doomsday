"""Hybrid Detection & Fusion Engine combining Rules + Isolation Forest + Random Forest."""
import threading
from pathlib import Path
from typing import Any, Dict, List, Optional

import joblib
import numpy as np
import pandas as pd

from backend.app.core.config import get_settings
from backend.app.ml.rules import DEFAULT_RULES, FEATURE_NAMES, evaluate_rules


SEVERITY_WEIGHTS = {
    "critical": 90.0,
    "high": 72.0,
    "medium": 50.0,
    "low": 25.0,
    "normal": 5.0,
}


def score_to_severity(score: float) -> str:
    if score >= 80:
        return "critical"
    if score >= 62:
        return "high"
    if score >= 38:
        return "medium"
    if score >= 18:
        return "low"
    return "normal"


class HybridDetectionEngine:
    """Thread-safe singleton loader & inference engine for DOOMSDAY."""

    def __init__(self) -> None:
        self._lock = threading.RLock()
        self.rf_model = None
        self.rf_classes: List[str] = []
        self.if_pipeline = None
        self.rules: List[Dict[str, Any]] = [dict(r) for r in DEFAULT_RULES]
        self.models_loaded = False
        self.load_models()

    def load_models(self) -> None:
        settings = get_settings()
        rf_path: Path = settings.ARTIFACTS_DIR / "random_forest.joblib"
        if_path: Path = settings.ARTIFACTS_DIR / "isolation_forest.joblib"

        with self._lock:
            self.rf_model = None
            self.if_pipeline = None
            self.rf_classes = []

            if rf_path.exists():
                try:
                    bundle = joblib.load(rf_path)
                    self.rf_model = bundle["model"]
                    self.rf_classes = list(bundle.get("classes", []))
                except Exception:
                    self.rf_model = None

            if if_path.exists():
                try:
                    bundle = joblib.load(if_path)
                    self.if_pipeline = bundle["pipeline"]
                except Exception:
                    self.if_pipeline = None

            self.models_loaded = (self.rf_model is not None) or (self.if_pipeline is not None)

    def set_rules(self, rules: List[Dict[str, Any]]) -> None:
        with self._lock:
            self.rules = [dict(r) for r in rules]

    def _to_frame(self, features: Dict[str, float]) -> pd.DataFrame:
        row = {}
        for name in FEATURE_NAMES:
            val = features.get(name, 0.0)
            try:
                f = float(val)
                row[name] = 0.0 if (np.isnan(f) or np.isinf(f)) else f
            except Exception:
                row[name] = 0.0
        return pd.DataFrame([row], columns=FEATURE_NAMES)

    def detect(self, features: Dict[str, float], repeat_events: int = 0) -> Dict[str, Any]:
        """Run all three engines and fuse outputs transparently."""
        with self._lock:
            rules_snapshot = list(self.rules)
            rf_model = self.rf_model
            if_pipeline = self.if_pipeline

        # 1. Rule-based engine
        triggered = evaluate_rules(features, rules_snapshot)
        rule_score = 0.0
        if triggered:
            max_sev = max(SEVERITY_WEIGHTS.get(r["severity"], 40.0) for r in triggered)
            # Small bonus for multiple independent rules firing
            rule_score = min(100.0, max_sev + (len(triggered) - 1) * 7.0)

        # 2. Isolation Forest (unsupervised anomaly detection)
        anomaly_score = 0.0
        is_anomaly = False
        if_raw_decision = None
        if if_pipeline is not None:
            X = self._to_frame(features)
            try:
                decision = float(if_pipeline.decision_function(X)[0])
                if_raw_decision = round(decision, 4)
                pred = int(if_pipeline.predict(X)[0])
                is_anomaly = pred == -1
                # Map decision_function (~[-0.35, +0.25]) smoothly to [0, 1]
                anomaly_score = float(np.clip(0.5 - decision * 2.4, 0.0, 1.0))
            except Exception:
                pass

        # 3. Random Forest (supervised classification)
        ml_prediction: Optional[str] = None
        ml_confidence: Optional[float] = None
        ml_proba_map: Dict[str, float] = {}
        if rf_model is not None:
            X = self._to_frame(features)
            try:
                probs = rf_model.predict_proba(X)[0]
                classes = list(rf_model.classes_)
                ml_proba_map = {str(c): round(float(p), 4) for c, p in zip(classes, probs)}
                best_idx = int(np.argmax(probs))
                ml_prediction = str(classes[best_idx])
                ml_confidence = round(float(probs[best_idx]), 4)
            except Exception:
                pass

        # ---- 4. Detection Fusion Layer (calibrated, non-naive) ----
        rf_attack_score = 0.0
        if ml_prediction and ml_prediction != "Benign" and ml_confidence is not None:
            base = 82.0 if ml_prediction == "DoS/DDoS" else 70.0 if ml_prediction in ("Port Scanning", "Brute Force") else 56.0
            rf_attack_score = base * ml_confidence

        if_risk_component = anomaly_score * 100.0 if is_anomaly else anomaly_score * 35.0
        repeat_bonus = min(15.0, repeat_events * 2.2)

        # Combine weighted evidence + strong consensus boost
        if triggered and ml_prediction and ml_prediction != "Benign" and is_anomaly:
            # All 3 engines corroborate
            fused_risk = max(rule_score, rf_attack_score) * 0.6 + if_risk_component * 0.25 + min(rule_score, rf_attack_score) * 0.2 + repeat_bonus
            method = "hybrid_consensus"
        elif triggered and ml_prediction and ml_prediction != "Benign":
            fused_risk = max(rule_score, rf_attack_score) * 0.72 + min(rule_score, rf_attack_score) * 0.28 + repeat_bonus
            method = "rules_plus_rf"
        elif ml_prediction and ml_prediction != "Benign" and (ml_confidence or 0.0) >= 0.55:
            fused_risk = rf_attack_score * 0.75 + if_risk_component * 0.25 + repeat_bonus
            method = "random_forest"
        elif triggered:
            fused_risk = rule_score * 0.8 + if_risk_component * 0.2 + repeat_bonus
            method = "rule_based"
        elif is_anomaly and anomaly_score >= 0.62:
            fused_risk = max(42.0, if_risk_component * 0.82) + repeat_bonus * 0.5
            method = "isolation_forest"
        else:
            fused_risk = min(16.0, if_risk_component * 0.25 + (rf_attack_score * 0.2))
            method = "hybrid_fusion"

        fused_risk = round(float(np.clip(fused_risk, 0.0, 100.0)), 1)
        severity = score_to_severity(fused_risk)

        # Distinguish confident attack vs unknown anomaly vs benign
        if fused_risk < 25.0:
            final_category = "Benign"
        elif ml_prediction and ml_prediction != "Benign" and (ml_confidence or 0.0) >= 0.50:
            final_category = ml_prediction
        elif triggered:
            # Choose highest severity rule's category
            top_rule = max(triggered, key=lambda r: SEVERITY_WEIGHTS.get(r["severity"], 0))
            final_category = top_rule["category"]
        elif is_anomaly:
            final_category = "Unknown Anomaly"
        else:
            final_category = "Traffic Anomaly"

        # Transparent explanation
        parts: List[str] = []
        if triggered:
            parts.append("Rules: " + " | ".join(f"[{r['rule_id']}] {r['explanation']}" for r in triggered[:3]))
        if ml_prediction is not None and ml_confidence is not None:
            parts.append(f"Random Forest classified flow as '{ml_prediction}' (confidence {ml_confidence * 100:.1f}%).")
        if is_anomaly:
            parts.append(f"Isolation Forest flagged an anomaly (score {anomaly_score:.2f}, decision {if_raw_decision}).")
        if not parts:
            parts.append("Flow stayed within normal baseline across rule checks and ML models.")

        return {
            "threat_category": final_category,
            "severity": severity,
            "risk_score": fused_risk,
            "is_threat": final_category != "Benign" and fused_risk >= 30.0,
            "detection_method": method,
            "model_prediction": ml_prediction,
            "ml_confidence": ml_confidence,
            "anomaly_score": round(anomaly_score, 4),
            "is_anomaly": is_anomaly,
            "triggered_rules": triggered,
            "explanation": " ".join(parts),
            "evidence": {
                "features": {k: round(float(v), 4) for k, v in features.items()},
                "score_breakdown": {
                    "rule_score": round(rule_score, 1),
                    "rf_attack_score": round(rf_attack_score, 1),
                    "if_anomaly_component": round(if_risk_component, 1),
                    "repeat_bonus": round(repeat_bonus, 1),
                    "fused_risk_score": fused_risk,
                },
                "rf_probabilities": ml_proba_map,
                "if_decision": if_raw_decision,
                "models_loaded": {"random_forest": rf_model is not None, "isolation_forest": if_pipeline is not None},
            },
        }


detection_engine = HybridDetectionEngine()
