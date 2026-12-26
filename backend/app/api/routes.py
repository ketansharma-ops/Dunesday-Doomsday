from collections import defaultdict
import csv
from datetime import datetime, timedelta, timezone
import io
import time
from typing import Any, Dict, List, Optional

import networkx as nx
from fastapi import APIRouter, Depends, Header, HTTPException, Query, Response
from fastapi.responses import StreamingResponse
from sqlalchemy import desc, func, or_, text
from sqlalchemy.orm import Session

from backend.app.core.config import get_settings
from backend.app.db.session import get_db
from backend.app.ml.engine import detection_engine
from backend.app.models.entities import (
    AuditLog,
    Connection,
    Device,
    DetectionRule,
    Incident,
    IncidentNote,
    ModelMetadata,
    ModelMetric,
    NetworkEvent,
    ResponseAction,
    SimulationConfig,
    SimulationDevice,
    ThreatDetection,
)
from backend.app.network.live_capture import list_network_interfaces, live_collector
from backend.app.network.pipeline import event_pipeline
from backend.app.network.schema import CommonPacketEvent, make_uid
from backend.app.schemas.api import (
    AgentBatchPayload,
    AssistantQueryRequest,
    AssistantQueryResponse,
    ConnectionOut,
    DeviceOut,
    EventOut,
    HealthResponse,
    IncidentDetail,
    IncidentNoteCreate,
    IncidentNoteOut,
    IncidentOut,
    IncidentUpdate,
    ModelMetadataOut,
    ModelMetricOut,
    ModelTrainRequest,
    MonitoringStartRequest,
    PaginatedEvents,
    PaginatedIncidents,
    PaginatedThreats,
    ResponseActionOut,
    ResponseActionRequest,
    RuleOut,
    RuleUpdate,
    SimulationDeviceCreate,
    SimulationScenarioRequest,
    SimulationStartRequest,
    ThreatOut,
    WhatIfRequest,
)
from backend.app.services.assistant import answer_security_query
from backend.app.services.seeder import run_training_and_persist, sync_engine_rules
from backend.app.simulation.engine import simulator
from backend.app.ws.manager import ws_manager


START_TIME = time.monotonic()
router = APIRouter(prefix="/api")


def _parse_range_cutoff(range_key: Optional[str]) -> Optional[datetime]:
    if not range_key or range_key == "all":
        return None
    mapping = {
        "15m": timedelta(minutes=15),
        "1h": timedelta(hours=1),
        "6h": timedelta(hours=6),
        "24h": timedelta(hours=24),
        "7d": timedelta(days=7),
        "30d": timedelta(days=30),
    }
    delta = mapping.get(range_key)
    return datetime.now(timezone.utc) - delta if delta else None


# ============================================================
# SYSTEM
# ============================================================
@router.get("/health", response_model=HealthResponse, tags=["System"])
def health_check(db: Session = Depends(get_db)):
    settings = get_settings()
    db_status = "ok"
    dialect = "unknown"
    try:
        db.execute(text("SELECT 1"))
        dialect = db.bind.dialect.name if db.bind else "unknown"
    except Exception as exc:
        db_status = f"error: {exc}"
    return HealthResponse(
        status="ok" if db_status == "ok" else "degraded",
        app=settings.APP_NAME,
        version="1.0.0",
        database=db_status,
        database_dialect=dialect,
        uptime_sec=round(time.monotonic() - START_TIME, 1),
        timestamp=datetime.now(timezone.utc),
    )


@router.get("/system/status", tags=["System"])
def system_status(db: Session = Depends(get_db)):
    settings = get_settings()
    trained_models = db.query(ModelMetadata).filter(ModelMetadata.status == "trained").count()
    total_models = db.query(ModelMetadata).count()
    mode = "live" if live_collector.is_running else ("simulation" if simulator.is_running else "idle")
    return {
        "app": settings.APP_NAME,
        "env": settings.APP_ENV,
        "mode": mode,
        "monitoring_running": live_collector.is_running,
        "simulation_running": simulator.is_running,
        "low_resource_mode": settings.LOW_RESOURCE_MODE,
        "database_dialect": db.bind.dialect.name if db.bind else "unknown",
        "models_trained": trained_models,
        "models_total": total_models,
        "ml_engine_loaded": detection_engine.models_loaded,
        "pipeline_queue_size": event_pipeline.queue.qsize(),
        "pipeline_queue_max": event_pipeline.queue.maxsize,
        "events_processed": event_pipeline.processed_count,
        "events_dropped": event_pipeline.dropped_count,
        "ws_clients": len(ws_manager.active_connections),
        "llm_configured": bool(settings.OPENAI_API_KEY),
        "uptime_sec": round(time.monotonic() - START_TIME, 1),
    }


@router.get("/system/interfaces", tags=["System"])
def system_interfaces():
    return list_network_interfaces()


@router.get("/audit-logs", tags=["System"])
def list_audit_logs(limit: int = Query(50, ge=1, le=200), db: Session = Depends(get_db)):
    rows = db.query(AuditLog).order_by(desc(AuditLog.timestamp)).limit(limit).all()
    return [
        {
            "id": r.id,
            "timestamp": r.timestamp,
            "actor": r.actor,
            "action": r.action,
            "target": r.target,
            "severity": r.severity,
            "details_json": r.details_json,
        }
        for r in rows
    ]


# ============================================================
# MONITORING
# ============================================================
@router.get("/monitoring/status", tags=["Monitoring"])
def monitoring_status():
    return {
        "live_running": live_collector.is_running,
        "active_interface": live_collector.active_interface,
        "captured_count": live_collector.captured_count,
        "last_error": live_collector.last_error,
        "simulation": simulator.get_status_dict(),
        "pipeline": {
            "processed": event_pipeline.processed_count,
            "threats": event_pipeline.threat_count,
            "dropped": event_pipeline.dropped_count,
            "queue_size": event_pipeline.queue.qsize(),
        },
    }


@router.post("/monitoring/start", tags=["Monitoring"])
def monitoring_start(payload: MonitoringStartRequest, db: Session = Depends(get_db)):
    if payload.mode == "live":
        res = live_collector.start(interface=payload.interface)
        db.add(
            AuditLog(
                actor="soc-admin",
                action="monitoring_start_live",
                target=payload.interface or "default",
                severity="info" if res["started"] else "warning",
                details_json=res,
            )
        )
        db.commit()
        ws_manager.enqueue("monitoring_status", monitoring_status())
        return res
    else:
        simulator.start(scenario=simulator.active_scenario)
        db.add(
            AuditLog(
                actor="soc-admin",
                action="monitoring_start_simulation",
                target="digital-twin",
                severity="info",
                details_json=simulator.get_status_dict(),
            )
        )
        db.commit()
        return {"started": True, "mode": "simulation", "error": None}


@router.post("/monitoring/stop", tags=["Monitoring"])
def monitoring_stop(db: Session = Depends(get_db)):
    live_collector.stop()
    simulator.stop()
    db.add(AuditLog(actor="soc-admin", action="monitoring_stop", target="all", severity="info"))
    db.commit()
    status = monitoring_status()
    ws_manager.enqueue("monitoring_status", status)
    return {"stopped": True, "status": status}


@router.get("/monitoring/events", response_model=PaginatedEvents, tags=["Monitoring"])
def list_events(
    page: int = Query(1, ge=1),
    page_size: int = Query(50, ge=10, le=200),
    ip: Optional[str] = None,
    protocol: Optional[str] = None,
    port: Optional[int] = None,
    mode: Optional[str] = None,
    suspicious_only: bool = False,
    range_key: Optional[str] = Query(None, alias="range"),
    db: Session = Depends(get_db),
):
    q = db.query(NetworkEvent)
    if ip:
        like = f"%{ip.strip()}%"
        q = q.filter(or_(NetworkEvent.src_ip.ilike(like), NetworkEvent.dst_ip.ilike(like)))
    if protocol and protocol.upper() != "ALL":
        q = q.filter(NetworkEvent.protocol == protocol.upper())
    if port is not None:
        q = q.filter(or_(NetworkEvent.src_port == port, NetworkEvent.dst_port == port))
    if mode and mode != "all":
        q = q.filter(NetworkEvent.mode == mode)
    if suspicious_only:
        q = q.filter(NetworkEvent.is_suspicious == True)  # noqa: E712
    cutoff = _parse_range_cutoff(range_key)
    if cutoff:
        q = q.filter(NetworkEvent.timestamp >= cutoff)

    total = q.count()
    items = (
        q.order_by(desc(NetworkEvent.timestamp), desc(NetworkEvent.id))
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )
    return PaginatedEvents(items=items, total=total, page=page, page_size=page_size)


# ============================================================
# DEVICES & TOPOLOGY
# ============================================================
@router.get("/devices", response_model=List[DeviceOut], tags=["Devices"])
def list_devices(
    risk: Optional[str] = None,
    search: Optional[str] = None,
    mode: Optional[str] = None,
    db: Session = Depends(get_db),
):
    q = db.query(Device)
    if mode and mode != "all":
        q = q.filter(Device.mode == mode)
    if search:
        like = f"%{search.strip()}%"
        q = q.filter(or_(Device.ip_address.ilike(like), Device.hostname.ilike(like), Device.device_role.ilike(like)))
    if risk and risk != "all":
        if risk == "high_risk":
            q = q.filter(Device.risk_score >= 65)
        elif risk == "suspicious":
            q = q.filter(Device.risk_score >= 30, Device.risk_score < 65)
        elif risk == "isolated":
            q = q.filter(Device.is_isolated == True)  # noqa: E712
        elif risk == "normal":
            q = q.filter(Device.risk_score < 30, Device.is_isolated == False)  # noqa: E712
    return q.order_by(desc(Device.risk_score), Device.ip_address).all()


@router.get("/devices/topology", tags=["Devices"])
def get_topology(mode: Optional[str] = None, db: Session = Depends(get_db)):
    dev_q = db.query(Device)
    conn_q = db.query(Connection)
    if mode and mode != "all":
        dev_q = dev_q.filter(Device.mode == mode)
        conn_q = conn_q.filter(Connection.mode == mode)

    devices = dev_q.all()
    conns = conn_q.all()
    sim_pos = {s.ip_address: (s.pos_x, s.pos_y, s.connected_to) for s in db.query(SimulationDevice).all()}

    nodes = []
    for idx, d in enumerate(devices):
        px, py, _ = sim_pos.get(d.ip_address, ((idx % 4) * 230 + 80, (idx // 4) * 160 + 60, []))
        nodes.append(
            {
                "id": d.ip_address,
                "ip_address": d.ip_address,
                "hostname": d.hostname,
                "role": d.device_role,
                "mode": d.mode,
                "status": "isolated" if d.is_isolated else d.status,
                "is_isolated": d.is_isolated,
                "is_blocked": d.is_blocked,
                "risk_score": d.risk_score,
                "packet_count": d.packet_count,
                "threat_count": d.threat_count,
                "bytes_in": d.bytes_in,
                "bytes_out": d.bytes_out,
                "position": {"x": px, "y": py},
            }
        )

    edge_map: Dict[tuple, Dict[str, Any]] = {}
    for c in conns:
        k = (c.src_ip, c.dst_ip)
        edge_map[k] = {
            "id": f"{c.src_ip}->{c.dst_ip}-{c.protocol}",
            "source": c.src_ip,
            "target": c.dst_ip,
            "protocol": c.protocol,
            "packet_count": c.packet_count,
            "byte_count": c.byte_count,
            "unique_ports": c.unique_ports,
            "risk_score": c.risk_score,
            "is_suspicious": c.is_suspicious,
        }

    # Include structural virtual links when no traffic edge exists yet
    known_ips = {n["ip_address"] for n in nodes}
    for ip, (_, _, peers) in sim_pos.items():
        if ip not in known_ips:
            continue
        for peer in peers or []:
            if peer in known_ips and (ip, peer) not in edge_map and (peer, ip) not in edge_map:
                edge_map[(ip, peer)] = {
                    "id": f"topo-{ip}->{peer}",
                    "source": ip,
                    "target": peer,
                    "protocol": "LINK",
                    "packet_count": 0,
                    "byte_count": 0,
                    "unique_ports": 0,
                    "risk_score": 0.0,
                    "is_suspicious": False,
                }

    return {"nodes": nodes, "edges": list(edge_map.values())}


@router.get("/devices/{device_id}", response_model=DeviceOut, tags=["Devices"])
def get_device(device_id: int, db: Session = Depends(get_db)):
    dev = db.query(Device).filter(Device.id == device_id).first()
    if not dev:
        raise HTTPException(status_code=404, detail="Device not found")
    return dev


@router.get("/devices/{device_id}/connections", response_model=List[ConnectionOut], tags=["Devices"])
def get_device_connections(device_id: int, db: Session = Depends(get_db)):
    dev = db.query(Device).filter(Device.id == device_id).first()
    if not dev:
        raise HTTPException(status_code=404, detail="Device not found")
    return (
        db.query(Connection)
        .filter(or_(Connection.src_ip == dev.ip_address, Connection.dst_ip == dev.ip_address))
        .order_by(desc(Connection.risk_score), desc(Connection.packet_count))
        .all()
    )


@router.get("/devices/{device_id}/threats", response_model=List[ThreatOut], tags=["Devices"])
def get_device_threats(device_id: int, db: Session = Depends(get_db)):
    dev = db.query(Device).filter(Device.id == device_id).first()
    if not dev:
        raise HTTPException(status_code=404, detail="Device not found")
    return (
        db.query(ThreatDetection)
        .filter(or_(ThreatDetection.src_ip == dev.ip_address, ThreatDetection.dst_ip == dev.ip_address))
        .order_by(desc(ThreatDetection.timestamp))
        .limit(50)
        .all()
    )


# ============================================================
# THREATS
# ============================================================
@router.get("/threats/statistics", tags=["Threats"])
def threat_statistics(db: Session = Depends(get_db)):
    sev_rows = db.query(ThreatDetection.severity, func.count(ThreatDetection.id)).group_by(ThreatDetection.severity).all()
    cat_rows = db.query(ThreatDetection.threat_category, func.count(ThreatDetection.id)).group_by(ThreatDetection.threat_category).all()
    method_rows = db.query(ThreatDetection.detection_method, func.count(ThreatDetection.id)).group_by(ThreatDetection.detection_method).all()
    total = sum(c for _, c in sev_rows)
    return {
        "total": total,
        "by_severity": {k: v for k, v in sev_rows},
        "by_category": {k: v for k, v in cat_rows},
        "by_method": {k: v for k, v in method_rows},
    }


@router.get("/threats/export", tags=["Threats"])
def export_threats_csv(severity: Optional[str] = None, category: Optional[str] = None, db: Session = Depends(get_db)):
    q = db.query(ThreatDetection)
    if severity and severity != "all":
        q = q.filter(ThreatDetection.severity == severity.lower())
    if category and category != "all":
        q = q.filter(ThreatDetection.threat_category == category)
    rows = q.order_by(desc(ThreatDetection.timestamp)).limit(1000).all()

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["event_uid", "timestamp", "mode", "src_ip", "dst_ip", "protocol", "threat_category", "severity", "risk_score", "detection_method", "model_prediction", "ml_confidence", "anomaly_score", "status", "explanation"])
    for r in rows:
        writer.writerow([r.event_uid, r.timestamp.isoformat(), r.mode, r.src_ip, r.dst_ip, r.protocol, r.threat_category, r.severity, r.risk_score, r.detection_method, r.model_prediction, r.ml_confidence, r.anomaly_score, r.status, r.explanation])
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=doomsday-threats.csv"},
    )


@router.get("/threats", response_model=PaginatedThreats, tags=["Threats"])
def list_threats(
    page: int = Query(1, ge=1),
    page_size: int = Query(40, ge=5, le=200),
    search: Optional[str] = None,
    severity: Optional[str] = None,
    category: Optional[str] = None,
    range_key: Optional[str] = Query(None, alias="range"),
    db: Session = Depends(get_db),
):
    q = db.query(ThreatDetection)
    if search:
        like = f"%{search.strip()}%"
        q = q.filter(or_(ThreatDetection.src_ip.ilike(like), ThreatDetection.dst_ip.ilike(like), ThreatDetection.event_uid.ilike(like), ThreatDetection.threat_category.ilike(like)))
    if severity and severity != "all":
        q = q.filter(ThreatDetection.severity == severity.lower())
    if category and category != "all":
        q = q.filter(ThreatDetection.threat_category == category)
    cutoff = _parse_range_cutoff(range_key)
    if cutoff:
        q = q.filter(ThreatDetection.timestamp >= cutoff)

    total = q.count()
    items = q.order_by(desc(ThreatDetection.timestamp), desc(ThreatDetection.id)).offset((page - 1) * page_size).limit(page_size).all()
    return PaginatedThreats(items=items, total=total, page=page, page_size=page_size)


@router.get("/threats/{threat_id}", response_model=ThreatOut, tags=["Threats"])
def get_threat(threat_id: int, db: Session = Depends(get_db)):
    row = db.query(ThreatDetection).filter(ThreatDetection.id == threat_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Threat detection not found")
    return row


# ============================================================
# INCIDENTS
# ============================================================
@router.get("/incidents", response_model=PaginatedIncidents, tags=["Incidents"])
def list_incidents(
    page: int = Query(1, ge=1),
    page_size: int = Query(30, ge=5, le=100),
    status: Optional[str] = None,
    severity: Optional[str] = None,
    search: Optional[str] = None,
    db: Session = Depends(get_db),
):
    q = db.query(Incident)
    if status and status != "all":
        q = q.filter(Incident.status == status)
    if severity and severity != "all":
        q = q.filter(Incident.severity == severity)
    if search:
        like = f"%{search.strip()}%"
        q = q.filter(or_(Incident.incident_uid.ilike(like), Incident.title.ilike(like), Incident.primary_src_ip.ilike(like)))
    total = q.count()
    items = q.order_by(desc(Incident.updated_at)).offset((page - 1) * page_size).limit(page_size).all()
    return PaginatedIncidents(items=items, total=total, page=page, page_size=page_size)


@router.get("/incidents/{incident_id}", response_model=IncidentDetail, tags=["Incidents"])
def get_incident(incident_id: int, db: Session = Depends(get_db)):
    inc = db.query(Incident).filter(Incident.id == incident_id).first()
    if not inc:
        raise HTTPException(status_code=404, detail="Incident not found")
    notes = db.query(IncidentNote).filter(IncidentNote.incident_id == inc.id).order_by(IncidentNote.created_at).all()
    threats = db.query(ThreatDetection).filter(ThreatDetection.incident_id == inc.id).order_by(desc(ThreatDetection.timestamp)).limit(50).all()
    responses = db.query(ResponseAction).filter(ResponseAction.incident_id == inc.id).order_by(desc(ResponseAction.created_at)).all()
    return IncidentDetail(
        **IncidentOut.model_validate(inc).model_dump(),
        notes=notes,
        threats=threats,
        responses=responses,
    )


@router.patch("/incidents/{incident_id}", response_model=IncidentOut, tags=["Incidents"])
def update_incident(incident_id: int, payload: IncidentUpdate, db: Session = Depends(get_db)):
    inc = db.query(Incident).filter(Incident.id == incident_id).first()
    if not inc:
        raise HTTPException(status_code=404, detail="Incident not found")
    if payload.status:
        inc.status = payload.status
        if payload.status in ("resolved", "false_positive"):
            inc.resolved_at = datetime.now(timezone.utc)
        for thr in db.query(ThreatDetection).filter(ThreatDetection.incident_id == inc.id).all():
            thr.status = "open" if payload.status == "new" else payload.status
    if payload.severity:
        inc.severity = payload.severity
    inc.updated_at = datetime.now(timezone.utc)
    db.add(
        AuditLog(
            actor="soc-analyst",
            action="incident_updated",
            target=inc.incident_uid,
            severity="info",
            details_json={"status": inc.status, "severity": inc.severity},
        )
    )
    db.commit()
    db.refresh(inc)
    ws_manager.enqueue("incident_update", {"id": inc.id, "incident_uid": inc.incident_uid, "status": inc.status})
    return inc


@router.post("/incidents/{incident_id}/notes", response_model=IncidentNoteOut, tags=["Incidents"])
def add_incident_note(incident_id: int, payload: IncidentNoteCreate, db: Session = Depends(get_db)):
    inc = db.query(Incident).filter(Incident.id == incident_id).first()
    if not inc:
        raise HTTPException(status_code=404, detail="Incident not found")
    note = IncidentNote(incident_id=inc.id, author=payload.author, content=payload.content)
    db.add(note)
    inc.updated_at = datetime.now(timezone.utc)
    db.add(AuditLog(actor=payload.author, action="incident_note_added", target=inc.incident_uid, severity="info"))
    db.commit()
    db.refresh(note)
    return note


# ============================================================
# RESPONSE CENTER
# ============================================================
@router.get("/responses", tags=["Response"])
def get_response_recommendations(db: Session = Depends(get_db)):
    """Build live actionable containment recommendations from high/medium risk devices."""
    risky_devices = (
        db.query(Device)
        .filter(Device.risk_score >= 30.0)
        .order_by(desc(Device.risk_score))
        .limit(12)
        .all()
    )
    recs = []
    for d in risky_devices:
        latest_thr = (
            db.query(ThreatDetection)
            .filter(ThreatDetection.src_ip == d.ip_address)
            .order_by(desc(ThreatDetection.timestamp))
            .first()
        )
        open_inc = (
            db.query(Incident)
            .filter(Incident.primary_src_ip == d.ip_address, Incident.status.in_(["new", "investigating"]))
            .order_by(desc(Incident.risk_score))
            .first()
        )
        recs.append(
            {
                "device_id": d.id,
                "ip_address": d.ip_address,
                "hostname": d.hostname,
                "role": d.device_role,
                "mode": d.mode,
                "risk_score": d.risk_score,
                "status": "isolated" if d.is_isolated else d.status,
                "is_isolated": d.is_isolated,
                "is_blocked": d.is_blocked,
                "threat_count": d.threat_count,
                "top_category": latest_thr.threat_category if latest_thr else "Suspicious Activity",
                "reason": latest_thr.explanation if latest_thr else "Elevated risk score observed across recent flows.",
                "recommended_action": "release_device" if d.is_isolated else ("isolate_device" if d.risk_score >= 55 else "block_ip"),
                "incident_id": open_inc.id if open_inc else None,
                "incident_uid": open_inc.incident_uid if open_inc else None,
                "live_guard": d.mode == "live",
            }
        )
    return {"recommendations": recs}


@router.get("/responses/history", response_model=List[ResponseActionOut], tags=["Response"])
def response_history(limit: int = Query(50, ge=1, le=200), db: Session = Depends(get_db)):
    return db.query(ResponseAction).order_by(desc(ResponseAction.created_at)).limit(limit).all()


@router.post("/responses/isolate", response_model=ResponseActionOut, tags=["Response"])
def isolate_device(payload: ResponseActionRequest, db: Session = Depends(get_db)):
    dev = db.query(Device).filter(Device.ip_address == payload.target_ip).first()
    if not dev:
        raise HTTPException(status_code=404, detail=f"Device {payload.target_ip} not found")

    risk_before = round(float(dev.risk_score or 0.0), 1)

    # Safety guard: Live network mode is recommendation-only by default
    if dev.mode == "live" and not payload.confirm_live:
        act = ResponseAction(
            action_uid=make_uid("RSP"),
            action_type="isolate_device",
            mode="live",
            target_ip=dev.ip_address,
            device_id=dev.id,
            incident_id=payload.incident_id,
            executed_by=payload.actor,
            status="blocked_live_guard",
            reason=f"{payload.reason} — Blocked by safety policy: live mode requires explicit authorization.",
            risk_before=risk_before,
            risk_after=risk_before,
            details_json={"policy": "recommendation_only_live_mode"},
        )
        db.add(act)
        db.commit()
        db.refresh(act)
        return act

    risk_after = round(max(5.0, risk_before * 0.22), 1)
    dev.is_isolated = True
    dev.is_blocked = True
    dev.status = "isolated"
    dev.risk_score = risk_after
    event_pipeline.mark_isolated(dev.ip_address, True)

    sim_dev = db.query(SimulationDevice).filter(SimulationDevice.ip_address == dev.ip_address).first()
    if sim_dev:
        sim_dev.is_isolated = True

    # Mark suspicious edges from this device as contained
    conns = db.query(Connection).filter(Connection.src_ip == dev.ip_address, Connection.is_suspicious == True).all()  # noqa: E712
    for c in conns:
        c.risk_score = round(c.risk_score * 0.25, 1)

    # Update associated incident(s)
    inc_q = db.query(Incident).filter(Incident.primary_src_ip == dev.ip_address, Incident.status.in_(["new", "investigating"]))
    if payload.incident_id:
        inc_q = db.query(Incident).filter(or_(Incident.id == payload.incident_id, Incident.primary_src_ip == dev.ip_address))
    updated_incs = inc_q.all()
    for inc in updated_incs:
        if inc.status in ("new", "investigating"):
            inc.status = "contained"
            inc.updated_at = datetime.now(timezone.utc)
        for thr in db.query(ThreatDetection).filter(ThreatDetection.incident_id == inc.id, ThreatDetection.status == "open").all():
            thr.status = "contained"

    act = ResponseAction(
        action_uid=make_uid("RSP"),
        action_type="isolate_device",
        mode=dev.mode,
        target_ip=dev.ip_address,
        device_id=dev.id,
        incident_id=payload.incident_id or (updated_incs[0].id if updated_incs else None),
        executed_by=payload.actor,
        status="simulated" if dev.mode == "simulation" else "executed",
        reason=payload.reason,
        risk_before=risk_before,
        risk_after=risk_after,
        details_json={"edges_contained": len(conns), "incidents_contained": len(updated_incs)},
    )
    db.add(act)
    db.add(
        AuditLog(
            actor=payload.actor,
            action="device_isolated",
            target=dev.ip_address,
            severity="warning",
            details_json={"risk_before": risk_before, "risk_after": risk_after, "mode": dev.mode},
        )
    )
    db.commit()
    db.refresh(act)
    ws_manager.enqueue("response_action", {"action": "isolate_device", "target_ip": dev.ip_address, "risk_before": risk_before, "risk_after": risk_after})
    return act


@router.post("/responses/release", response_model=ResponseActionOut, tags=["Response"])
def release_device(payload: ResponseActionRequest, db: Session = Depends(get_db)):
    dev = db.query(Device).filter(Device.ip_address == payload.target_ip).first()
    if not dev:
        raise HTTPException(status_code=404, detail=f"Device {payload.target_ip} not found")
    risk_before = round(float(dev.risk_score or 0.0), 1)
    dev.is_isolated = False
    dev.is_blocked = False
    dev.status = "normal" if risk_before < 30 else "suspicious"
    event_pipeline.mark_isolated(dev.ip_address, False)
    sim_dev = db.query(SimulationDevice).filter(SimulationDevice.ip_address == dev.ip_address).first()
    if sim_dev:
        sim_dev.is_isolated = False
        sim_dev.is_compromised = False

    act = ResponseAction(
        action_uid=make_uid("RSP"),
        action_type="release_device",
        mode=dev.mode,
        target_ip=dev.ip_address,
        device_id=dev.id,
        incident_id=payload.incident_id,
        executed_by=payload.actor,
        status="simulated" if dev.mode == "simulation" else "executed",
        reason=payload.reason,
        risk_before=risk_before,
        risk_after=risk_before,
    )
    db.add(act)
    db.add(AuditLog(actor=payload.actor, action="device_released", target=dev.ip_address, severity="info"))
    db.commit()
    db.refresh(act)
    return act


@router.post("/responses/block", response_model=ResponseActionOut, tags=["Response"])
def block_ip(payload: ResponseActionRequest, db: Session = Depends(get_db)):
    dev = db.query(Device).filter(Device.ip_address == payload.target_ip).first()
    if not dev:
        raise HTTPException(status_code=404, detail=f"Device {payload.target_ip} not found")
    risk_before = round(float(dev.risk_score or 0.0), 1)
    if dev.mode == "live" and not payload.confirm_live:
        act = ResponseAction(
            action_uid=make_uid("RSP"),
            action_type="block_ip",
            mode="live",
            target_ip=dev.ip_address,
            device_id=dev.id,
            executed_by=payload.actor,
            status="blocked_live_guard",
            reason="Live mode is recommendation-only by default.",
            risk_before=risk_before,
            risk_after=risk_before,
        )
        db.add(act)
        db.commit()
        db.refresh(act)
        return act

    risk_after = round(max(10.0, risk_before * 0.42), 1)
    dev.is_blocked = True
    dev.risk_score = risk_after
    act = ResponseAction(
        action_uid=make_uid("RSP"),
        action_type="block_ip",
        mode=dev.mode,
        target_ip=dev.ip_address,
        device_id=dev.id,
        incident_id=payload.incident_id,
        executed_by=payload.actor,
        status="simulated" if dev.mode == "simulation" else "executed",
        reason=payload.reason,
        risk_before=risk_before,
        risk_after=risk_after,
    )
    db.add(act)
    db.add(AuditLog(actor=payload.actor, action="ip_blocked_simulated", target=dev.ip_address, severity="warning"))
    db.commit()
    db.refresh(act)
    return act


# ============================================================
# SIMULATION / DIGITAL TWIN
# ============================================================
@router.get("/simulation/state", tags=["Simulation"])
def simulation_state(db: Session = Depends(get_db)):
    simulator.ensure_default_devices()
    sim_devices = db.query(SimulationDevice).order_by(SimulationDevice.ip_address).all()
    dev_map = {d.ip_address: d for d in db.query(Device).all()}
    cfg = db.query(SimulationConfig).filter(SimulationConfig.name == "default").first()
    return {
        "status": simulator.get_status_dict(),
        "config": {"active_scenario": cfg.active_scenario if cfg else "normal", "intensity": cfg.intensity if cfg else 1.0, "speed": cfg.speed if cfg else 1.0},
        "devices": [
            {
                "id": sd.id,
                "ip_address": sd.ip_address,
                "hostname": sd.hostname,
                "role": sd.role,
                "subnet": sd.subnet,
                "is_compromised": sd.is_compromised,
                "is_isolated": sd.is_isolated,
                "is_online": sd.is_online,
                "pos_x": sd.pos_x,
                "pos_y": sd.pos_y,
                "connected_to": sd.connected_to,
                "risk_score": dev_map[sd.ip_address].risk_score if sd.ip_address in dev_map else 0.0,
                "status": ("isolated" if sd.is_isolated else dev_map[sd.ip_address].status) if sd.ip_address in dev_map else "normal",
            }
            for sd in sim_devices
        ],
    }


@router.post("/simulation/start", tags=["Simulation"])
def simulation_start(payload: SimulationStartRequest):
    simulator.start(scenario=payload.scenario, intensity=payload.intensity, speed=payload.speed)
    return {"started": True, **simulator.get_status_dict()}


@router.post("/simulation/stop", tags=["Simulation"])
def simulation_stop():
    simulator.stop()
    return {"stopped": True, **simulator.get_status_dict()}


@router.post("/simulation/reset", tags=["Simulation"])
def simulation_reset():
    return simulator.reset_environment()


@router.post("/simulation/devices", tags=["Simulation"])
def add_simulation_device(payload: SimulationDeviceCreate, db: Session = Depends(get_db)):
    if db.query(SimulationDevice).filter(SimulationDevice.ip_address == payload.ip_address).first():
        raise HTTPException(status_code=409, detail="Device IP already exists in simulation.")
    sd = SimulationDevice(
        ip_address=payload.ip_address,
        hostname=payload.hostname,
        role=payload.role,
        subnet=payload.subnet,
        connected_to=payload.connected_to,
        pos_x=payload.pos_x or 320.0,
        pos_y=payload.pos_y or 580.0,
    )
    db.add(sd)
    if not db.query(Device).filter(Device.ip_address == payload.ip_address).first():
        db.add(Device(ip_address=payload.ip_address, hostname=payload.hostname, device_role=payload.role, mode="simulation", status="normal", risk_score=0.0))
    db.commit()
    db.refresh(sd)
    return {"id": sd.id, "ip_address": sd.ip_address, "hostname": sd.hostname, "role": sd.role}


@router.delete("/simulation/devices/{device_id}", tags=["Simulation"])
def remove_simulation_device(device_id: int, db: Session = Depends(get_db)):
    sd = db.query(SimulationDevice).filter(SimulationDevice.id == device_id).first()
    if not sd:
        raise HTTPException(status_code=404, detail="Simulation device not found")
    ip = sd.ip_address
    db.delete(sd)
    dev = db.query(Device).filter(Device.ip_address == ip, Device.mode == "simulation").first()
    if dev:
        db.delete(dev)
    db.commit()
    return {"deleted": True, "ip_address": ip}


@router.post("/simulation/scenarios", tags=["Simulation"])
def run_simulation_scenario(payload: SimulationScenarioRequest):
    simulator.active_scenario = payload.scenario
    simulator.intensity = payload.intensity
    simulator.speed = payload.speed
    res = simulator.generate_scenario_burst(
        scenario=payload.scenario,
        intensity=payload.intensity,
        source_ip=payload.source_ip,
        target_ip=payload.target_ip,
        burst_count=payload.burst_count,
        flush_now=True,
    )
    ws_manager.enqueue("scenario_complete", {"scenario": payload.scenario, **res})
    return {"scenario": payload.scenario, **res}


@router.post("/simulation/what-if", tags=["Simulation"])
def simulation_what_if(payload: WhatIfRequest, db: Session = Depends(get_db)):
    """Graph-based What-If Digital Twin impact calculation using NetworkX."""
    sim_devices = db.query(SimulationDevice).all()
    devices = db.query(Device).all()
    dev_map = {d.ip_address: d for d in devices}

    G = nx.Graph()
    for sd in sim_devices:
        risk = dev_map[sd.ip_address].risk_score if sd.ip_address in dev_map else 0.0
        G.add_node(sd.ip_address, hostname=sd.hostname, role=sd.role, risk=risk, isolated=sd.is_isolated)
    for sd in sim_devices:
        if not sd.is_isolated:
            for peer in sd.connected_to or []:
                if G.has_node(peer) and not G.nodes[peer].get("isolated", False):
                    G.add_edge(sd.ip_address, peer)

    risks = [dev_map[sd.ip_address].risk_score if sd.ip_address in dev_map else 0.0 for sd in sim_devices]
    avg_risk_before = round(sum(risks) / max(len(risks), 1), 1)
    max_risk_before = round(max(risks, default=0.0), 1)
    exposure_before = round(max(0.0, 100.0 - min(92.0, max_risk_before * 0.65 + avg_risk_before * 0.35)), 1)

    target = payload.target_ip
    if not target and dev_map:
        target = max(dev_map.values(), key=lambda d: d.risk_score).ip_address

    if payload.action == "isolate_device" and target and G.has_node(target):
        deg = G.degree(target)
        reachable_before = len(nx.node_connected_component(G, target)) - 1
        G_after = G.copy()
        G_after.remove_edges_from(list(G.edges(target)))
        new_risks = [
            (r * 0.22 if sd.ip_address == target else r * 0.78)
            for sd, r in zip(sim_devices, risks)
        ]
        avg_after = round(sum(new_risks) / max(len(new_risks), 1), 1)
        max_after = round(max(new_risks, default=0.0), 1)
        sec_after = round(max(0.0, 100.0 - min(92.0, max_after * 0.65 + avg_after * 0.35)), 1)
        return {
            "action": payload.action,
            "target_ip": target,
            "before": {"security_score": exposure_before, "avg_risk": avg_risk_before, "max_risk": max_risk_before, "reachable_hosts": reachable_before, "active_links": G.number_of_edges()},
            "after": {"security_score": sec_after, "avg_risk": avg_after, "max_risk": max_after, "reachable_hosts": 0, "active_links": G_after.number_of_edges()},
            "summary": f"Isolating {target} severs {deg} direct link(s) and eliminates lateral reachability to {reachable_before} host(s), projecting security score improvement from {exposure_before} to {sec_after}.",
        }

    elif payload.action == "multi_compromise":
        affected = min(len(sim_devices), 3)
        new_risks = [min(100.0, max(r, 78.0)) if i < affected else min(100.0, r + 18.0) for i, r in enumerate(risks)]
        avg_after = round(sum(new_risks) / max(len(new_risks), 1), 1)
        max_after = round(max(new_risks, default=0.0), 1)
        sec_after = round(max(0.0, 100.0 - min(95.0, max_after * 0.65 + avg_after * 0.35)), 1)
        return {
            "action": payload.action,
            "before": {"security_score": exposure_before, "avg_risk": avg_risk_before, "max_risk": max_risk_before, "compromised_nodes": sum(1 for sd in sim_devices if sd.is_compromised)},
            "after": {"security_score": sec_after, "avg_risk": avg_after, "max_risk": max_after, "compromised_nodes": affected},
            "summary": f"Simultaneous compromise of {affected} hosts cascades lateral risk across the subnet, pushing average risk from {avg_risk_before} to {avg_after}.",
        }

    elif payload.action == "traffic_surge":
        mult = payload.multiplier
        new_risks = [min(100.0, r * min(2.2, 1.0 + (mult - 1.0) * 0.28) + (12.0 if r == 0 else 0)) for r in risks]
        avg_after = round(sum(new_risks) / max(len(new_risks), 1), 1)
        max_after = round(max(new_risks, default=0.0), 1)
        sec_after = round(max(0.0, 100.0 - min(95.0, max_after * 0.65 + avg_after * 0.35)), 1)
        return {
            "action": payload.action,
            "multiplier": mult,
            "before": {"security_score": exposure_before, "avg_risk": avg_risk_before, "max_risk": max_risk_before},
            "after": {"security_score": sec_after, "avg_risk": avg_after, "max_risk": max_after},
            "summary": f"A {mult:.1f}x traffic surge would trigger packet-rate and bandwidth rules on core gateways, projecting security score shift from {exposure_before} to {sec_after}.",
        }

    else:  # ignore_threat
        new_risks = [min(100.0, r * 1.45 + 14.0) if r >= 25 else min(100.0, r + 11.0) for r in risks]
        avg_after = round(sum(new_risks) / max(len(new_risks), 1), 1)
        max_after = round(max(new_risks, default=0.0), 1)
        sec_after = round(max(0.0, 100.0 - min(95.0, max_after * 0.65 + avg_after * 0.35)), 1)
        return {
            "action": payload.action,
            "before": {"security_score": exposure_before, "avg_risk": avg_risk_before, "max_risk": max_risk_before},
            "after": {"security_score": sec_after, "avg_risk": avg_after, "max_risk": max_after},
            "summary": f"Ignoring active threats allows lateral movement across connected peers, eroding security score from {exposure_before} down to {sec_after}.",
        }


# ============================================================
# RULES
# ============================================================
@router.get("/rules", response_model=List[RuleOut], tags=["Detection Rules"])
def list_rules(db: Session = Depends(get_db)):
    return db.query(DetectionRule).order_by(DetectionRule.rule_id).all()


@router.patch("/rules/{rule_id}", response_model=RuleOut, tags=["Detection Rules"])
def update_rule(rule_id: str, payload: RuleUpdate, db: Session = Depends(get_db)):
    row = db.query(DetectionRule).filter(DetectionRule.rule_id == rule_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Rule not found")
    if payload.threshold is not None:
        row.threshold = payload.threshold
    if payload.enabled is not None:
        row.enabled = payload.enabled
    if payload.severity is not None:
        row.severity = payload.severity
    db.commit()
    db.refresh(row)
    sync_engine_rules(db)
    return row


# ============================================================
# ML MODELS
# ============================================================
@router.get("/models", response_model=List[ModelMetadataOut], tags=["Models"])
def list_models(db: Session = Depends(get_db)):
    metas = db.query(ModelMetadata).order_by(ModelMetadata.model_key).all()
    out = []
    for m in metas:
        latest = db.query(ModelMetric).filter(ModelMetric.model_id == m.id).order_by(desc(ModelMetric.evaluated_at)).first()
        out.append(
            ModelMetadataOut(
                id=m.id,
                model_key=m.model_key,
                model_name=m.model_name,
                model_type=m.model_type,
                status=m.status,
                version=m.version,
                dataset_name=m.dataset_name,
                dataset_samples=m.dataset_samples,
                feature_names=m.feature_names or [],
                classes=m.classes or [],
                hyperparameters=m.hyperparameters or {},
                trained_at=m.trained_at,
                latest_metric=ModelMetricOut.model_validate(latest) if latest else None,
            )
        )
    return out


@router.get("/models/metrics", tags=["Models"])
def model_metrics(db: Session = Depends(get_db)):
    models = list_models(db)
    return {"models": [m.model_dump() for m in models], "engine_loaded": detection_engine.models_loaded}


@router.post("/models/train", tags=["Models"])
def trigger_model_training(payload: ModelTrainRequest, db: Session = Depends(get_db)):
    try:
        res = run_training_and_persist(db, dataset_path=payload.dataset_path, sample_count=payload.sample_count)
        db.add(
            AuditLog(
                actor="soc-admin",
                action="models_trained",
                target=res["dataset_name"],
                severity="info",
                details_json={"samples": res["dataset_samples"], "rf_f1": res["random_forest"]["f1_score"], "if_f1": res["isolation_forest"]["f1_score"]},
            )
        )
        db.commit()
        return {
            "status": "trained",
            "dataset_name": res["dataset_name"],
            "dataset_samples": res["dataset_samples"],
            "random_forest_f1": res["random_forest"]["f1_score"],
            "isolation_forest_f1": res["isolation_forest"]["f1_score"],
        }
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc))


# ============================================================
# AI ASSISTANT
# ============================================================
@router.post("/assistant/query", response_model=AssistantQueryResponse, tags=["Assistant"])
def assistant_query(payload: AssistantQueryRequest, db: Session = Depends(get_db)):
    res = answer_security_query(
        db,
        query=payload.query,
        context_ip=payload.context_ip,
        context_incident_id=payload.context_incident_id,
    )
    return AssistantQueryResponse(**res)


# ============================================================
# ANALYTICS
# ============================================================
@router.get("/analytics/overview", tags=["Analytics"])
def analytics_overview(
    range_key: Optional[str] = Query(None, alias="range"),
    severity: Optional[str] = None,
    db: Session = Depends(get_db),
):
    cutoff = _parse_range_cutoff(range_key)
    ev_q = db.query(NetworkEvent)
    thr_q = db.query(ThreatDetection)
    if cutoff:
        ev_q = ev_q.filter(NetworkEvent.timestamp >= cutoff)
        thr_q = thr_q.filter(ThreatDetection.timestamp >= cutoff)
    if severity and severity != "all":
        thr_q = thr_q.filter(ThreatDetection.severity == severity.lower())

    total_devices = db.query(Device).count()
    active_connections = db.query(Connection).count()
    total_events = ev_q.count()
    total_bytes = ev_q.with_entities(func.coalesce(func.sum(NetworkEvent.packet_size), 0)).scalar() or 0
    inbound_bytes = ev_q.filter(NetworkEvent.direction == "inbound").with_entities(func.coalesce(func.sum(NetworkEvent.packet_size), 0)).scalar() or 0
    outbound_bytes = ev_q.filter(NetworkEvent.direction == "outbound").with_entities(func.coalesce(func.sum(NetworkEvent.packet_size), 0)).scalar() or 0
    internal_bytes = ev_q.filter(NetworkEvent.direction == "internal").with_entities(func.coalesce(func.sum(NetworkEvent.packet_size), 0)).scalar() or 0
    total_threats = thr_q.count()
    critical_incidents = db.query(Incident).filter(Incident.severity == "critical", Incident.status.in_(["new", "investigating"])).count()
    open_incidents = db.query(Incident).filter(Incident.status.in_(["new", "investigating"])).count()

    devices = db.query(Device).all()
    max_risk = max((d.risk_score for d in devices), default=0.0)
    avg_risk = (sum(d.risk_score for d in devices) / len(devices)) if devices else 0.0
    security_score = round(max(0.0, 100.0 - min(88.0, max_risk * 0.58 + avg_risk * 0.35 + open_incidents * 2.5)), 1) if (devices or total_threats) else 100.0

    # Risk distribution
    risk_dist = {"normal": 0, "low": 0, "suspicious": 0, "high_risk": 0, "isolated": 0}
    for d in devices:
        if d.is_isolated:
            risk_dist["isolated"] += 1
        elif d.risk_score >= 65:
            risk_dist["high_risk"] += 1
        elif d.risk_score >= 30:
            risk_dist["suspicious"] += 1
        elif d.risk_score >= 10:
            risk_dist["low"] += 1
        else:
            risk_dist["normal"] += 1

    # Recent threats
    recent = thr_q.order_by(desc(ThreatDetection.timestamp)).limit(8).all()
    mode = "live" if live_collector.is_running else ("simulation" if simulator.is_running else "idle")

    return {
        "security_score": security_score,
        "total_devices": total_devices,
        "active_connections": active_connections,
        "total_events": total_events,
        "total_bytes": int(total_bytes),
        "inbound_bytes": int(inbound_bytes),
        "outbound_bytes": int(outbound_bytes),
        "internal_bytes": int(internal_bytes),
        "total_threats": total_threats,
        "critical_incidents": critical_incidents,
        "open_incidents": open_incidents,
        "risk_distribution": risk_dist,
        "monitoring_mode": mode,
        "network_health": "CRITICAL" if critical_incidents > 0 else ("ELEVATED" if open_incidents > 0 else "NOMINAL"),
        "recent_events": [
            {
                "id": r.id,
                "event_uid": r.event_uid,
                "timestamp": r.timestamp,
                "src_ip": r.src_ip,
                "dst_ip": r.dst_ip,
                "threat_category": r.threat_category,
                "severity": r.severity,
                "risk_score": r.risk_score,
                "detection_method": r.detection_method,
                "status": r.status,
            }
            for r in recent
        ],
    }


@router.get("/analytics/traffic", tags=["Analytics"])
def analytics_traffic(range_key: Optional[str] = Query(None, alias="range"), db: Session = Depends(get_db)):
    cutoff = _parse_range_cutoff(range_key)
    q = db.query(NetworkEvent)
    if cutoff:
        q = q.filter(NetworkEvent.timestamp >= cutoff)
    rows = q.order_by(desc(NetworkEvent.timestamp)).limit(1500).all()

    proto_counts: Dict[str, int] = defaultdict(int)
    bucket_bytes: Dict[str, int] = defaultdict(int)
    bucket_susp: Dict[str, int] = defaultdict(int)
    bucket_pkts: Dict[str, int] = defaultdict(int)

    for r in reversed(rows):
        proto_counts[r.protocol] += 1
        label = r.timestamp.strftime("%H:%M:%S")
        # Group into 5-second visual buckets to prevent noisy charts
        sec_bucket = (r.timestamp.second // 5) * 5
        key = r.timestamp.strftime(f"%H:%M:{sec_bucket:02d}")
        bucket_bytes[key] += r.packet_size
        bucket_pkts[key] += 1
        if r.is_suspicious:
            bucket_susp[key] += 1

    keys = sorted(bucket_bytes.keys())[-24:]
    timeline = [
        {
            "time": k,
            "bytes": bucket_bytes[k],
            "packets": bucket_pkts[k],
            "suspicious": bucket_susp[k],
        }
        for k in keys
    ]
    return {"timeline": timeline, "protocols": dict(proto_counts), "sampled_events": len(rows)}


@router.get("/analytics/threats", tags=["Analytics"])
def analytics_threats(db: Session = Depends(get_db)):
    return threat_statistics(db)


@router.get("/analytics/risk", tags=["Analytics"])
def analytics_risk(db: Session = Depends(get_db)):
    devices = db.query(Device).order_by(desc(Device.risk_score)).limit(15).all()
    return {
        "devices": [
            {
                "ip_address": d.ip_address,
                "hostname": d.hostname,
                "role": d.device_role,
                "risk_score": d.risk_score,
                "status": "isolated" if d.is_isolated else d.status,
                "threat_count": d.threat_count,
            }
            for d in devices
        ]
    }


# ============================================================
# LOCAL NETWORK AGENT INGEST (Hybrid Mode)
# ============================================================
@router.post("/agent/ingest", tags=["Agent"])
def agent_ingest(
    payload: AgentBatchPayload,
    x_agent_token: Optional[str] = Header(default=None),
):
    settings = get_settings()
    if settings.AGENT_AUTH_TOKEN and x_agent_token != settings.AGENT_AUTH_TOKEN:
        raise HTTPException(status_code=401, detail="Invalid agent authentication token")

    accepted = 0
    for item in payload.events[:200]:
        try:
            evt = CommonPacketEvent(
                src_ip=str(item["src_ip"]),
                dst_ip=str(item["dst_ip"]),
                src_port=int(item.get("src_port", 0)),
                dst_port=int(item.get("dst_port", 0)),
                protocol=str(item.get("protocol", "TCP")).upper(),
                packet_size=int(item.get("packet_size", 64)),
                mode="live",
                tcp_flags=str(item.get("tcp_flags", "")),
                direction=str(item.get("direction", "internal")),
                meta={"agent_id": payload.agent_id},
            )
            if event_pipeline.submit(evt):
                accepted += 1
        except Exception:
            continue
    return {"accepted": accepted, "received": len(payload.events)}
