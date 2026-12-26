"""Evidence-grounded AI Security Assistant.

Never invents incidents, IPs, or ML results. Uses live DB queries.
Optional OpenAI-compatible LLM integration when OPENAI_API_KEY is configured.
"""
from datetime import datetime, timezone
import re
from typing import Any, Dict, List, Optional

import httpx
from sqlalchemy import desc
from sqlalchemy.orm import Session

from backend.app.core.config import get_settings
from backend.app.models.entities import (
    Connection,
    Device,
    Incident,
    ResponseAction,
    ThreatDetection,
)


IP_REGEX = re.compile(r"\b(?:\d{1,3}\.){3}\d{1,3}\b")

SUGGESTED_QUESTIONS = [
    "What are the current critical threats?",
    "Which device has the highest risk?",
    "Why was this device flagged?",
    "Summarize the latest incidents.",
    "Which devices communicated with the suspicious device?",
    "What happens if I isolate the highest risk device?",
    "Generate a security summary.",
]


def _call_optional_llm(query: str, evidence_text: str) -> Optional[str]:
    settings = get_settings()
    if not settings.OPENAI_API_KEY:
        return None
    base = (settings.OPENAI_BASE_URL or "https://api.openai.com/v1").rstrip("/")
    url = f"{base}/chat/completions"
    payload = {
        "model": settings.OPENAI_MODEL,
        "messages": [
            {
                "role": "system",
                "content": (
                    "You are DOOMSDAY SOC Assistant. Answer concisely using ONLY the provided backend telemetry evidence. "
                    "Never invent IP addresses, incidents, scores, or facts not present in the evidence."
                ),
            },
            {
                "role": "user",
                "content": f"Question: {query}\n\nVerified Backend Evidence:\n{evidence_text}",
            },
        ],
        "temperature": 0.2,
        "max_tokens": 380,
    }
    try:
        with httpx.Client(timeout=12.0) as client:
            resp = client.post(url, headers={"Authorization": f"Bearer {settings.OPENAI_API_KEY}"}, json=payload)
            resp.raise_for_status()
            data = resp.json()
            return data["choices"][0]["message"]["content"].strip()
    except Exception:
        return None


def answer_security_query(
    db: Session,
    query: str,
    context_ip: Optional[str] = None,
    context_incident_id: Optional[int] = None,
) -> Dict[str, Any]:
    q_low = query.lower()
    matched_ips = IP_REGEX.findall(query)
    target_ip = matched_ips[0] if matched_ips else context_ip

    evidence: List[Dict[str, Any]] = []
    intent = "security_summary"
    answer_lines: List[str] = []

    top_devices = db.query(Device).order_by(desc(Device.risk_score), desc(Device.threat_count)).limit(5).all()
    critical_threats = (
        db.query(ThreatDetection)
        .filter(ThreatDetection.severity.in_(["critical", "high"]))
        .order_by(desc(ThreatDetection.timestamp))
        .limit(8)
        .all()
    )
    recent_incidents = db.query(Incident).order_by(desc(Incident.updated_at)).limit(6).all()

    if not target_ip and top_devices and top_devices[0].risk_score > 0:
        default_risky_ip = top_devices[0].ip_address
    else:
        default_risky_ip = target_ip

    # Route by intent
    if ("critical" in q_low or "high" in q_low) and "threat" in q_low:
        intent = "critical_threats"
        if not critical_threats:
            answer_lines.append("There are currently no critical or high-severity threats recorded in the database.")
        else:
            answer_lines.append(f"Found {len(critical_threats)} recent critical/high-severity threat detections:")
            for t in critical_threats[:5]:
                answer_lines.append(
                    f"- [{t.event_uid}] {t.severity.upper()} {t.threat_category} from {t.src_ip} -> {t.dst_ip} "
                    f"(risk {t.risk_score:.1f}/100, method: {t.detection_method})."
                )
                evidence.append(
                    {
                        "type": "threat",
                        "id": t.event_uid,
                        "src_ip": t.src_ip,
                        "dst_ip": t.dst_ip,
                        "category": t.threat_category,
                        "severity": t.severity,
                        "risk_score": t.risk_score,
                        "explanation": t.explanation,
                    }
                )

    elif "highest risk" in q_low or "riskiest" in q_low or "most dangerous" in q_low:
        intent = "highest_risk_device"
        if not top_devices or top_devices[0].risk_score == 0:
            answer_lines.append("No elevated-risk devices are currently recorded. All observed devices are near baseline (0.0 risk).")
        else:
            d = top_devices[0]
            answer_lines.append(
                f"Highest-risk device is {d.hostname} ({d.ip_address}, role: {d.device_role}) with risk score {d.risk_score:.1f}/100, "
                f"status '{d.status}', and {d.threat_count} associated threat detections."
            )
            if d.is_isolated:
                answer_lines.append("Note: this device is currently ISOLATED in Simulation Mode.")
            else:
                answer_lines.append("Recommended action: Review its threat evidence and consider simulated isolation in the Response Center.")
            for dev in top_devices[:3]:
                evidence.append(
                    {
                        "type": "device",
                        "ip": dev.ip_address,
                        "hostname": dev.hostname,
                        "role": dev.device_role,
                        "risk_score": dev.risk_score,
                        "status": dev.status,
                        "threat_count": dev.threat_count,
                        "is_isolated": dev.is_isolated,
                    }
                )

    elif "why" in q_low and ("flag" in q_low or "suspicious" in q_low or "detect" in q_low or "device" in q_low):
        intent = "explain_flag"
        focus_ip = default_risky_ip
        if not focus_ip:
            answer_lines.append("No flagged device is currently in the database. Run a scenario in Simulation Lab or start monitoring first.")
        else:
            threats = (
                db.query(ThreatDetection)
                .filter(ThreatDetection.src_ip == focus_ip)
                .order_by(desc(ThreatDetection.risk_score), desc(ThreatDetection.timestamp))
                .limit(5)
                .all()
            )
            dev = db.query(Device).filter(Device.ip_address == focus_ip).first()
            if not threats:
                answer_lines.append(f"Device {focus_ip} has no threat detections flagged against it.")
            else:
                t = threats[0]
                answer_lines.append(
                    f"Device {dev.hostname if dev else focus_ip} ({focus_ip}) was flagged for '{t.threat_category}' "
                    f"with severity {t.severity.upper()} and fused risk score {t.risk_score:.1f}/100."
                )
                answer_lines.append(f"Detection method: {t.detection_method}.")
                answer_lines.append(f"Evidence explanation: {t.explanation}")
                if t.triggered_rules:
                    rule_ids = ", ".join(r.get("rule_id", "") for r in t.triggered_rules)
                    answer_lines.append(f"Triggered rules: {rule_ids}.")
                if t.model_prediction:
                    conf = f"{t.ml_confidence * 100:.1f}%" if t.ml_confidence is not None else "n/a"
                    answer_lines.append(f"Random Forest classification: {t.model_prediction} (confidence {conf}).")
                if t.anomaly_score is not None:
                    answer_lines.append(f"Isolation Forest anomaly score: {t.anomaly_score:.2f} (anomaly={t.is_anomaly}).")
                evidence.append(
                    {
                        "type": "threat_evidence",
                        "event_uid": t.event_uid,
                        "src_ip": focus_ip,
                        "category": t.threat_category,
                        "risk_score": t.risk_score,
                        "triggered_rules": t.triggered_rules,
                        "model_prediction": t.model_prediction,
                        "ml_confidence": t.ml_confidence,
                        "anomaly_score": t.anomaly_score,
                        "score_breakdown": (t.evidence_json or {}).get("score_breakdown", {}),
                    }
                )

    elif "communicat" in q_low or "connected" in q_low or "talk" in q_low or "peer" in q_low:
        intent = "device_connections"
        focus_ip = default_risky_ip
        if not focus_ip:
            answer_lines.append("No suspicious device identified yet to inspect connections.")
        else:
            conns = (
                db.query(Connection)
                .filter((Connection.src_ip == focus_ip) | (Connection.dst_ip == focus_ip))
                .order_by(desc(Connection.risk_score), desc(Connection.packet_count))
                .limit(10)
                .all()
            )
            if not conns:
                answer_lines.append(f"No recorded connections found involving {focus_ip}.")
            else:
                peers = sorted({c.dst_ip if c.src_ip == focus_ip else c.src_ip for c in conns})
                answer_lines.append(f"Device {focus_ip} communicated with {len(peers)} observed peer(s): {', '.join(peers)}.")
                for c in conns[:6]:
                    tag = "SUSPICIOUS" if c.is_suspicious else "normal"
                    answer_lines.append(
                        f"- {c.src_ip} -> {c.dst_ip} ({c.protocol}): {c.packet_count} pkts, {c.unique_ports} port(s), risk {c.risk_score:.1f} [{tag}]."
                    )
                    evidence.append(
                        {
                            "type": "connection",
                            "src_ip": c.src_ip,
                            "dst_ip": c.dst_ip,
                            "protocol": c.protocol,
                            "packets": c.packet_count,
                            "risk_score": c.risk_score,
                            "is_suspicious": c.is_suspicious,
                        }
                    )

    elif "isolate" in q_low or "what happens if" in q_low or "what should i do" in q_low or "recommend" in q_low:
        intent = "response_simulation"
        focus_ip = default_risky_ip
        if not focus_ip:
            answer_lines.append("All monitored devices are currently low-risk. No isolation action is currently required.")
        else:
            dev = db.query(Device).filter(Device.ip_address == focus_ip).first()
            conns = db.query(Connection).filter(Connection.src_ip == focus_ip, Connection.is_suspicious == True).all()  # noqa: E712
            risk_before = dev.risk_score if dev else 0.0
            risk_after = round(max(0.0, risk_before * 0.22), 1)
            answer_lines.append(
                f"Simulated impact analysis for isolating {focus_ip} ({dev.hostname if dev else 'host'}):"
            )
            answer_lines.append(
                f"- Estimated device risk drops from {risk_before:.1f} to {risk_after:.1f}/100 ({len(conns)} suspicious outbound edge(s) severed)."
            )
            answer_lines.append(
                "- Live network mode remains recommendation-only by default. Execute simulated containment from Response Center -> Isolate Device."
            )
            evidence.append(
                {
                    "type": "what_if",
                    "target_ip": focus_ip,
                    "risk_before": risk_before,
                    "projected_risk_after": risk_after,
                    "suspicious_edges_blocked": len(conns),
                }
            )

    elif "incident" in q_low:
        intent = "incident_summary"
        if not recent_incidents:
            answer_lines.append("No security incidents have been opened yet.")
        else:
            answer_lines.append(f"Latest {len(recent_incidents)} security incident(s):")
            for inc in recent_incidents:
                answer_lines.append(
                    f"- [{inc.incident_uid}] {inc.title} | Severity: {inc.severity.upper()} | Status: {inc.status} | Events: {inc.event_count} | Risk: {inc.risk_score:.1f}"
                )
                evidence.append(
                    {
                        "type": "incident",
                        "incident_uid": inc.incident_uid,
                        "title": inc.title,
                        "severity": inc.severity,
                        "status": inc.status,
                        "risk_score": inc.risk_score,
                        "event_count": inc.event_count,
                    }
                )

    else:
        intent = "security_summary"
        dev_count = db.query(Device).count()
        thr_count = db.query(ThreatDetection).count()
        inc_open = db.query(Incident).filter(Incident.status.in_(["new", "investigating"])).count()
        resp_count = db.query(ResponseAction).count()
        max_risk = max((d.risk_score for d in top_devices), default=0.0)
        overall_score = round(max(0.0, 100.0 - min(85.0, max_risk * 0.72 + inc_open * 3.5)), 1)
        answer_lines.append(
            f"DOOMSDAY Security Posture Summary: Overall Security Score {overall_score}/100 across {dev_count} monitored device(s)."
        )
        answer_lines.append(
            f"- Total threat detections: {thr_count} | Open incidents: {inc_open} | Recorded response actions: {resp_count}."
        )
        if top_devices and top_devices[0].risk_score > 0:
            answer_lines.append(
                f"- Highest risk device: {top_devices[0].hostname} ({top_devices[0].ip_address}) at risk {top_devices[0].risk_score:.1f}/100."
            )
        if recent_incidents:
            answer_lines.append(
                f"- Most recent incident: [{recent_incidents[0].incident_uid}] {recent_incidents[0].title} ({recent_incidents[0].status})."
            )
        evidence.append(
            {
                "type": "summary",
                "security_score": overall_score,
                "devices": dev_count,
                "threats": thr_count,
                "open_incidents": inc_open,
                "responses": resp_count,
            }
        )

    evidence_text = "\n".join(answer_lines)
    llm_answer = _call_optional_llm(query, evidence_text)
    if llm_answer:
        return {
            "answer": llm_answer,
            "engine": "llm_grounded",
            "intent": intent,
            "evidence": evidence,
            "suggested_questions": SUGGESTED_QUESTIONS,
            "timestamp": datetime.now(timezone.utc),
        }

    return {
        "answer": "\n".join(answer_lines),
        "engine": "rule_grounded",
        "intent": intent,
        "evidence": evidence,
        "suggested_questions": SUGGESTED_QUESTIONS,
        "timestamp": datetime.now(timezone.utc),
    }
