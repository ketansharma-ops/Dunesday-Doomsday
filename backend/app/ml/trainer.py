"""Training and evaluation pipeline for Isolation Forest and Random Forest models.

Supports:
1. External CIC-IDS2017 / CSE-CIC-IDS2018 CSV datasets (if supplied via dataset_path).
2. Deterministic synthetic flow dataset for local dev/hackathon reproducibility.
   Clearly labels the dataset source in model metadata so metrics are never misrepresented.
"""
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple
import time

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest, RandomForestClassifier
from sklearn.metrics import (
    accuracy_score,
    classification_report,
    confusion_matrix,
    precision_recall_fscore_support,
)
from sklearn.model_selection import train_test_split
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from backend.app.core.config import get_settings
from backend.app.ml.rules import CLASS_LABELS, FEATURE_NAMES


def _clip_nonneg(arr: np.ndarray, min_val: float = 0.0) -> np.ndarray:
    return np.clip(arr, min_val, None)


def generate_synthetic_dataset(n_samples: int = 2400, seed: int = 42) -> pd.DataFrame:
    """Generate realistic multi-class network flow features with controlled overlap."""
    rng = np.random.default_rng(seed)
    counts = {
        "Benign": int(n_samples * 0.44),
        "Port Scanning": int(n_samples * 0.16),
        "DoS/DDoS": int(n_samples * 0.16),
        "Brute Force": int(n_samples * 0.13),
        "Suspicious Connection": n_samples
        - int(n_samples * 0.44)
        - int(n_samples * 0.16)
        - int(n_samples * 0.16)
        - int(n_samples * 0.13),
    }

    rows: List[pd.DataFrame] = []

    # 1. Benign flows
    n = counts["Benign"]
    dur = _clip_nonneg(rng.lognormal(mean=1.4, sigma=0.7, size=n), 0.2)
    pkts = _clip_nonneg(rng.normal(loc=14, scale=7, size=n), 2).round()
    avg_sz = _clip_nonneg(rng.normal(loc=520, scale=210, size=n), 64)
    total_bytes = pkts * avg_sz
    rows.append(
        pd.DataFrame(
            {
                "duration_sec": dur,
                "total_packets": pkts,
                "total_bytes": total_bytes,
                "packets_per_sec": pkts / dur,
                "bytes_per_sec": total_bytes / dur,
                "dst_port_diversity": _clip_nonneg(rng.poisson(lam=1.3, size=n), 1),
                "connection_freq": _clip_nonneg(rng.normal(loc=6.0, scale=3.2, size=n), 1.0),
                "failed_conn_ratio": np.clip(rng.beta(a=1.1, b=18, size=n), 0, 1),
                "avg_packet_size": avg_sz,
                "syn_ratio": np.clip(rng.beta(a=1.5, b=8, size=n), 0, 1),
                "label": "Benign",
            }
        )
    )

    # 2. Port Scanning
    n = counts["Port Scanning"]
    dur = _clip_nonneg(rng.normal(loc=3.0, scale=1.4, size=n), 0.4)
    pkts = _clip_nonneg(rng.normal(loc=38, scale=15, size=n), 8).round()
    avg_sz = _clip_nonneg(rng.normal(loc=74, scale=22, size=n), 44)
    total_bytes = pkts * avg_sz
    rows.append(
        pd.DataFrame(
            {
                "duration_sec": dur,
                "total_packets": pkts,
                "total_bytes": total_bytes,
                "packets_per_sec": pkts / dur,
                "bytes_per_sec": total_bytes / dur,
                "dst_port_diversity": _clip_nonneg(rng.normal(loc=20, scale=8, size=n), 6).round(),
                "connection_freq": _clip_nonneg(rng.normal(loc=36, scale=11, size=n), 10),
                "failed_conn_ratio": np.clip(rng.beta(a=5.0, b=3.0, size=n), 0, 1),
                "avg_packet_size": avg_sz,
                "syn_ratio": np.clip(rng.beta(a=7.0, b=2.5, size=n), 0, 1),
                "label": "Port Scanning",
            }
        )
    )

    # 3. DoS / DDoS
    n = counts["DoS/DDoS"]
    dur = _clip_nonneg(rng.normal(loc=2.2, scale=0.9, size=n), 0.3)
    pps = _clip_nonneg(rng.normal(loc=260, scale=95, size=n), 85)
    pkts = (pps * dur).round()
    avg_sz = _clip_nonneg(rng.normal(loc=980, scale=320, size=n), 60)
    total_bytes = pkts * avg_sz
    rows.append(
        pd.DataFrame(
            {
                "duration_sec": dur,
                "total_packets": pkts,
                "total_bytes": total_bytes,
                "packets_per_sec": pps,
                "bytes_per_sec": total_bytes / dur,
                "dst_port_diversity": _clip_nonneg(rng.poisson(lam=1.8, size=n), 1),
                "connection_freq": _clip_nonneg(rng.normal(loc=72, scale=24, size=n), 18),
                "failed_conn_ratio": np.clip(rng.beta(a=3.2, b=3.5, size=n), 0, 1),
                "avg_packet_size": avg_sz,
                "syn_ratio": np.clip(rng.beta(a=8.0, b=2.0, size=n), 0, 1),
                "label": "DoS/DDoS",
            }
        )
    )

    # 4. Brute Force
    n = counts["Brute Force"]
    dur = _clip_nonneg(rng.normal(loc=6.0, scale=2.3, size=n), 1.0)
    pkts = _clip_nonneg(rng.normal(loc=48, scale=18, size=n), 12).round()
    avg_sz = _clip_nonneg(rng.normal(loc=240, scale=85, size=n), 80)
    total_bytes = pkts * avg_sz
    rows.append(
        pd.DataFrame(
            {
                "duration_sec": dur,
                "total_packets": pkts,
                "total_bytes": total_bytes,
                "packets_per_sec": pkts / dur,
                "bytes_per_sec": total_bytes / dur,
                "dst_port_diversity": _clip_nonneg(rng.poisson(lam=1.2, size=n), 1),
                "connection_freq": _clip_nonneg(rng.normal(loc=34, scale=10, size=n), 12),
                "failed_conn_ratio": np.clip(rng.beta(a=8.5, b=2.2, size=n), 0, 1),
                "avg_packet_size": avg_sz,
                "syn_ratio": np.clip(rng.beta(a=2.5, b=5.0, size=n), 0, 1),
                "label": "Brute Force",
            }
        )
    )

    # 5. Suspicious Connection (beaconing / lateral / exfil)
    n = counts["Suspicious Connection"]
    dur = _clip_nonneg(rng.normal(loc=9.5, scale=3.5, size=n), 1.5)
    pkts = _clip_nonneg(rng.normal(loc=65, scale=24, size=n), 15).round()
    avg_sz = _clip_nonneg(rng.normal(loc=1150, scale=260, size=n), 400)
    total_bytes = pkts * avg_sz
    rows.append(
        pd.DataFrame(
            {
                "duration_sec": dur,
                "total_packets": pkts,
                "total_bytes": total_bytes,
                "packets_per_sec": pkts / dur,
                "bytes_per_sec": total_bytes / dur,
                "dst_port_diversity": _clip_nonneg(rng.normal(loc=5.2, scale=2.0, size=n), 2).round(),
                "connection_freq": _clip_nonneg(rng.normal(loc=28, scale=8, size=n), 12),
                "failed_conn_ratio": np.clip(rng.beta(a=2.2, b=6.0, size=n), 0, 1),
                "avg_packet_size": avg_sz,
                "syn_ratio": np.clip(rng.beta(a=2.8, b=5.2, size=n), 0, 1),
                "label": "Suspicious Connection",
            }
        )
    )

    df = pd.concat(rows, ignore_index=True).sample(frac=1.0, random_state=seed).reset_index(drop=True)
    return df


def _load_cic_dataset(path: Path) -> Optional[Tuple[pd.DataFrame, str]]:
    """Best-effort loader for CIC-IDS2017/2018 CSV files mapped into our feature schema."""
    if not path.exists():
        return None
    df = pd.read_csv(path, low_memory=False)
    df.columns = [c.strip() for c in df.columns]
    label_col = next((c for c in df.columns if c.lower() == "label"), None)
    if not label_col:
        raise ValueError(f"CSV at {path} missing 'Label' column required for supervised training.")

    def col(*names: str, default: float = 0.0) -> pd.Series:
        for nm in names:
            if nm in df.columns:
                return pd.to_numeric(df[nm], errors="coerce").fillna(default)
        return pd.Series(default, index=df.index, dtype=float)

    dur_sec = np.clip(col("Flow Duration") / 1_000_000.0, 0.05, None)
    fwd_pkts = col("Total Fwd Packets", "Tot Fwd Pkts")
    bwd_pkts = col("Total Backward Packets", "Tot Bwd Pkts")
    total_pkts = np.clip(fwd_pkts + bwd_pkts, 1, None)
    total_bytes = np.clip(col("Total Length of Fwd Packets", "TotLen Fwd Pkts") + col("Total Length of Bwd Packets", "TotLen Bwd Pkts"), 0, None)
    pps = col("Flow Packets/s", "Flow Pkts/s")
    bps = col("Flow Bytes/s", "Flow Byts/s")
    avg_sz = col("Average Packet Size", "Pkt Size Avg")
    syn = col("SYN Flag Count", "SYN Flag Cnt")

    def map_label(raw: str) -> str:
        low = str(raw).lower()
        if "benign" in low:
            return "Benign"
        if "port" in low and "scan" in low:
            return "Port Scanning"
        if "dos" in low or "ddos" in low or "flood" in low:
            return "DoS/DDoS"
        if "brute" in low or "patator" in low or "ssh" in low or "ftp" in low:
            return "Brute Force"
        return "Suspicious Connection"

    mapped = pd.DataFrame(
        {
            "duration_sec": dur_sec,
            "total_packets": total_pkts,
            "total_bytes": total_bytes,
            "packets_per_sec": np.where(pps > 0, pps, total_pkts / dur_sec),
            "bytes_per_sec": np.where(bps > 0, bps, total_bytes / dur_sec),
            "dst_port_diversity": 1.0,
            "connection_freq": np.clip(total_pkts / dur_sec * 2.0, 1.0, None),
            "failed_conn_ratio": np.clip(col("RST Flag Count", "RST Flag Cnt") / total_pkts, 0, 1),
            "avg_packet_size": np.where(avg_sz > 0, avg_sz, total_bytes / total_pkts),
            "syn_ratio": np.clip(syn / total_pkts, 0, 1),
            "label": df[label_col].apply(map_label),
        }
    ).replace([np.inf, -np.inf], np.nan).dropna()

    if len(mapped) > 25000:
        mapped = mapped.sample(n=25000, random_state=42)
    return mapped, f"CIC-IDS CSV ({path.name})"


def train_all_models(dataset_path: Optional[str] = None, sample_count: int = 2400) -> Dict[str, Any]:
    settings = get_settings()
    artifacts_dir = settings.ARTIFACTS_DIR
    artifacts_dir.mkdir(parents=True, exist_ok=True)

    dataset_name = "Synthetic-NetFlow-Benchmark (Local Dev)"
    df: Optional[pd.DataFrame] = None

    if dataset_path:
        loaded = _load_cic_dataset(Path(dataset_path))
        if loaded:
            df, dataset_name = loaded
    else:
        csv_candidates = list(settings.DATA_DIR.glob("*.csv"))
        if csv_candidates:
            try:
                loaded = _load_cic_dataset(csv_candidates[0])
                if loaded:
                    df, dataset_name = loaded
            except Exception:
                df = None

    if df is None:
        df = generate_synthetic_dataset(n_samples=sample_count, seed=42)

    X = df[FEATURE_NAMES].astype(float)
    y = df["label"].astype(str)

    # Stratified split — zero data leakage
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.25, random_state=42, stratify=y
    )

    now = datetime.now(timezone.utc)

    # ---- 1. Random Forest Classifier ----
    rf_hyper = {
        "n_estimators": 100,
        "max_depth": 14,
        "min_samples_leaf": 2,
        "class_weight": "balanced",
        "random_state": 42,
    }
    rf_model = RandomForestClassifier(**rf_hyper, n_jobs=-1)
    rf_model.fit(X_train, y_train)

    t0 = time.perf_counter()
    rf_preds = rf_model.predict(X_test)
    rf_elapsed_ms = (time.perf_counter() - t0) * 1000.0
    rf_latency_ms = rf_elapsed_ms / max(len(X_test), 1)

    present_labels = [lbl for lbl in CLASS_LABELS if lbl in set(y_test) or lbl in set(rf_preds)]
    rf_acc = float(accuracy_score(y_test, rf_preds))
    rf_prec, rf_rec, rf_f1, _ = precision_recall_fscore_support(
        y_test, rf_preds, average="weighted", zero_division=0
    )
    rf_cm = confusion_matrix(y_test, rf_preds, labels=present_labels)
    rf_report = classification_report(y_test, rf_preds, labels=present_labels, output_dict=True, zero_division=0)

    # False positive rate: Benign misclassified as attack / total actual Benign
    benign_mask = y_test == "Benign"
    rf_fpr = float(np.sum((rf_preds != "Benign") & benign_mask) / max(np.sum(benign_mask), 1))

    rf_dist = {str(k): int(v) for k, v in pd.Series(rf_preds).value_counts().items()}
    rf_path = artifacts_dir / "random_forest.joblib"
    joblib.dump(
        {"model": rf_model, "features": FEATURE_NAMES, "classes": list(rf_model.classes_), "trained_at": now.isoformat()},
        rf_path,
    )

    # ---- 2. Isolation Forest (unsupervised trained on Benign baseline only) ----
    X_train_benign = X_train[y_train == "Benign"]
    if_hyper = {
        "n_estimators": 100,
        "contamination": 0.08,
        "max_samples": "auto",
        "random_state": 42,
    }
    if_pipeline = Pipeline(
        [
            ("scaler", StandardScaler()),
            ("model", IsolationForest(**if_hyper, n_jobs=-1)),
        ]
    )
    if_pipeline.fit(X_train_benign)

    t1 = time.perf_counter()
    raw_if_preds = if_pipeline.predict(X_test)  # -1 anomaly, 1 normal
    if_elapsed_ms = (time.perf_counter() - t1) * 1000.0
    if_latency_ms = if_elapsed_ms / max(len(X_test), 1)

    y_test_bin = np.where(y_test == "Benign", 0, 1)
    if_pred_bin = np.where(raw_if_preds == -1, 1, 0)
    if_acc = float(accuracy_score(y_test_bin, if_pred_bin))
    if_prec, if_rec, if_f1, _ = precision_recall_fscore_support(
        y_test_bin, if_pred_bin, average="binary", zero_division=0
    )
    if_cm = confusion_matrix(y_test_bin, if_pred_bin, labels=[0, 1])
    if_fpr = float(if_cm[0, 1] / max(if_cm[0, 0] + if_cm[0, 1], 1))
    if_dist = {"Normal": int(np.sum(if_pred_bin == 0)), "Anomaly": int(np.sum(if_pred_bin == 1))}

    if_path = artifacts_dir / "isolation_forest.joblib"
    joblib.dump(
        {"pipeline": if_pipeline, "features": FEATURE_NAMES, "trained_at": now.isoformat()},
        if_path,
    )

    return {
        "trained_at": now,
        "dataset_name": dataset_name,
        "dataset_samples": int(len(df)),
        "random_forest": {
            "artifact_path": str(rf_path),
            "classes": list(rf_model.classes_),
            "hyperparameters": rf_hyper,
            "accuracy": round(rf_acc, 4),
            "precision": round(float(rf_prec), 4),
            "recall": round(float(rf_rec), 4),
            "f1_score": round(float(rf_f1), 4),
            "false_positive_rate": round(rf_fpr, 4),
            "avg_latency_ms": round(rf_latency_ms, 4),
            "confusion_matrix": {"labels": present_labels, "matrix": rf_cm.tolist()},
            "class_report": rf_report,
            "classification_dist": rf_dist,
            "notes": f"Evaluated on {len(X_test)} stratified holdout flows ({dataset_name}).",
        },
        "isolation_forest": {
            "artifact_path": str(if_path),
            "classes": ["Normal", "Anomaly"],
            "hyperparameters": if_hyper,
            "accuracy": round(if_acc, 4),
            "precision": round(float(if_prec), 4),
            "recall": round(float(if_rec), 4),
            "f1_score": round(float(if_f1), 4),
            "false_positive_rate": round(if_fpr, 4),
            "avg_latency_ms": round(if_latency_ms, 4),
            "confusion_matrix": {"labels": ["Normal", "Anomaly"], "matrix": if_cm.tolist()},
            "class_report": None,
            "classification_dist": if_dist,
            "notes": f"Trained unsupervised on {len(X_train_benign)} benign flows; evaluated on {len(X_test)} mixed holdout flows.",
        },
    }
