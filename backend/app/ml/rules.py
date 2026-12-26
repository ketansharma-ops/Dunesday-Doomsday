from typing import Any, Dict, List


FEATURE_NAMES: List[str] = [
    "duration_sec",
    "total_packets",
    "total_bytes",
    "packets_per_sec",
    "bytes_per_sec",
    "dst_port_diversity",
    "connection_freq",
    "failed_conn_ratio",
    "avg_packet_size",
    "syn_ratio",
]

CLASS_LABELS: List[str] = [
    "Benign",
    "Port Scanning",
    "DoS/DDoS",
    "Brute Force",
    "Suspicious Connection",
]

DEFAULT_RULES: List[Dict[str, Any]] = [
    {
        "rule_id": "R-001",
        "name": "Port Scan Burst",
        "description": "Triggers when a source contacts many distinct destination ports in a single flow window.",
        "category": "Port Scanning",
        "severity": "high",
        "metric": "dst_port_diversity",
        "operator": ">=",
        "threshold": 8.0,
        "enabled": True,
        "explanation_template": "Source probed {value:.0f} distinct destination ports (threshold >= {threshold:.0f}).",
    },
    {
        "rule_id": "R-002",
        "name": "High Packet Rate / Flood",
        "description": "Triggers when packet rate exceeds normal baseline, indicating DoS/DDoS-like flooding.",
        "category": "DoS/DDoS",
        "severity": "critical",
        "metric": "packets_per_sec",
        "operator": ">=",
        "threshold": 120.0,
        "enabled": True,
        "explanation_template": "Packet rate reached {value:.1f} pkt/s (threshold >= {threshold:.1f} pkt/s).",
    },
    {
        "rule_id": "R-003",
        "name": "Rapid Connection Frequency",
        "description": "Detects bursts of repeated connection attempts from a single source.",
        "category": "Suspicious Connection",
        "severity": "medium",
        "metric": "connection_freq",
        "operator": ">=",
        "threshold": 25.0,
        "enabled": True,
        "explanation_template": "Connection frequency reached {value:.1f} conn/min (threshold >= {threshold:.1f}).",
    },
    {
        "rule_id": "R-004",
        "name": "Repeated Failed Auth / Brute Force",
        "description": "Detects elevated failed connection or authentication ratio targeting services.",
        "category": "Brute Force",
        "severity": "high",
        "metric": "failed_conn_ratio",
        "operator": ">=",
        "threshold": 0.45,
        "enabled": True,
        "explanation_template": "Failed connection ratio reached {value:.2f} (threshold >= {threshold:.2f}).",
    },
    {
        "rule_id": "R-005",
        "name": "SYN Flood Ratio",
        "description": "Flags flows dominated by incomplete TCP SYN handshakes.",
        "category": "DoS/DDoS",
        "severity": "high",
        "metric": "syn_ratio",
        "operator": ">=",
        "threshold": 0.75,
        "enabled": True,
        "explanation_template": "TCP SYN ratio reached {value:.2f} (threshold >= {threshold:.2f}).",
    },
    {
        "rule_id": "R-006",
        "name": "Bandwidth Spike",
        "description": "Flags unusually high byte throughput per second from one flow.",
        "category": "Traffic Anomaly",
        "severity": "medium",
        "metric": "bytes_per_sec",
        "operator": ">=",
        "threshold": 85000.0,
        "enabled": True,
        "explanation_template": "Throughput spiked to {value:.0f} B/s (threshold >= {threshold:.0f} B/s).",
    },
]

_OPS = {
    ">=": lambda a, b: a >= b,
    ">": lambda a, b: a > b,
    "<=": lambda a, b: a <= b,
    "<": lambda a, b: a < b,
    "==": lambda a, b: a == b,
}


def evaluate_rules(features: Dict[str, float], rules: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    triggered: List[Dict[str, Any]] = []
    for rule in rules:
        if not rule.get("enabled", True):
            continue
        metric = rule["metric"]
        if metric not in features:
            continue
        value = float(features[metric])
        threshold = float(rule["threshold"])
        op = _OPS.get(rule.get("operator", ">="), _OPS[">="])
        if op(value, threshold):
            # Ignore R-005 when tiny benign packet count (<=3)
            if rule["rule_id"] == "R-005" and features.get("total_packets", 0) < 5:
                continue
            explanation = rule["explanation_template"].format(value=value, threshold=threshold)
            triggered.append(
                {
                    "rule_id": rule["rule_id"],
                    "name": rule["name"],
                    "category": rule["category"],
                    "severity": rule["severity"],
                    "metric": metric,
                    "value": round(value, 4),
                    "threshold": threshold,
                    "explanation": explanation,
                }
            )
    return triggered
