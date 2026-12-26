"""Unified background ingestion, flow feature extraction, detection, and incident correlation pipeline."""
from collections import defaultdict
from datetime import datetime, timedelta, timezone
import queue
import threading
import time
from typing import Any, Dict, List, Optional, Set, Tuple

from sqlalchemy import func

from backend.app.core.config import get_settings
from backend.app.db.session import SessionLocal
from backend.app.ml.engine import detection_engine, score_to_severity
from backend.app.models.entities import (
    AuditLog,
    Connection,
    Device,
    Incident,
    NetworkEvent,
    NetworkFlow,
    ThreatDetection,
)
from backend.app.network.schema import CommonPacketEvent, make_uid
from backend.app.ws.manager import ws_manager


class _FlowBucket:
    __slots__ = (
        "src_ip", "dst_ip", "protocol", "mode", "start", "end",
        "packets", "bytes", "dst_ports", "syn_count", "failed_count",
        "scenario_tag", "src_hostname", "dst_hostname", "src_role", "dst_role",
    )

    def __init__(self, evt: CommonPacketEvent) -> None:
        self.src_ip = evt.src_ip
        self.dst_ip = evt.dst_ip
        self.protocol = evt.protocol
        self.mode = evt.mode
        self.start = evt.timestamp
        self.end = evt.timestamp
        self.packets = 0
        self.bytes = 0
        self.dst_ports: Set[int] = set()
        self.syn_count = 0
        self.failed_count = 0
        self.scenario_tag = evt.scenario_tag
        self.src_hostname = evt.src_hostname
        self.dst_hostname = evt.dst_hostname
        self.src_role = evt.src_role
        self.dst_role = evt.dst_role
        self.add(evt)

    def add(self, evt: CommonPacketEvent) -> None:
        if evt.timestamp < self.start:
            self.start = evt.timestamp
        if evt.timestamp > self.end:
            self.end = evt.timestamp
        self.packets += 1
        self.bytes += evt.packet_size
        self.dst_ports.add(evt.dst_port)
        flags = (evt.tcp_flags or "").upper()
        if "S" in flags and "A" not in flags:
            self.syn_count += 1
        if "R" in flags or evt.auth_failed:
            self.failed_count += 1
        if evt.scenario_tag:
            self.scenario_tag = evt.scenario_tag

    def to_features(self) -> Dict[str, float]:
        dur = max((self.end - self.start).total_seconds(), 0.25)
        pps = self.packets / dur
        bps = self.bytes / dur
        conn_freq = max(1.0, (self.packets / dur) * 1.4)
        failed_ratio = self.failed_count / max(self.packets, 1)
        avg_size = self.bytes / max(self.packets, 1)
        syn_ratio = self.syn_count / max(self.packets, 1)
        return {
            "duration_sec": round(dur, 3),
            "total_packets": float(self.packets),
            "total_bytes": float(self.bytes),
            "packets_per_sec": round(pps, 3),
            "bytes_per_sec": round(bps, 2),
            "dst_port_diversity": float(len(self.dst_ports)),
            "connection_freq": round(conn_freq, 3),
            "failed_conn_ratio": round(failed_ratio, 4),
            "avg_packet_size": round(avg_size, 2),
            "syn_ratio": round(syn_ratio, 4),
        }


class NetworkEventPipeline:
    """Bounded queue + batched DB persistence + hybrid ML detection."""

    def __init__(self) -> None:
        settings = get_settings()
        self.queue: queue.Queue[CommonPacketEvent] = queue.Queue(maxsize=settings.MONITORING_QUEUE_MAXSIZE)
        self.batch_size = settings.BATCH_INSERT_SIZE
        self.flush_interval = settings.BATCH_FLUSH_INTERVAL_SEC
        self._stop_event = threading.Event()
        self._worker: Optional[threading.Thread] = None
        self._lock = threading.Lock()
        self.dropped_count = 0
        self.processed_count = 0
        self.threat_count = 0
        self._recent_threats_by_ip: Dict[str, int] = defaultdict(int)
        self._isolated_ips: Set[str] = set()

    def start(self) -> None:
        with self._lock:
            if self._worker and self._worker.is_alive():
                return
            self._stop_event.clear()
            self._worker = threading.Thread(target=self._run, name="doomsday-pipeline", daemon=True)
            self._worker.start()

    def stop(self) -> None:
        self._stop_event.set()
        if self._worker and self._worker.is_alive():
            self._worker.join(timeout=3.0)

    def mark_isolated(self, ip: str, isolated: bool) -> None:
        with self._lock:
            if isolated:
                self._isolated_ips.add(ip)
            else:
                self._isolated_ips.discard(ip)

    def is_isolated(self, ip: str) -> bool:
        with self._lock:
            return ip in self._isolated_ips

    def submit(self, evt: CommonPacketEvent) -> bool:
        try:
            self.queue.put_nowait(evt)
            return True
        except queue.Full:
            self.dropped_count += 1
            return False

    def submit_and_flush_now(self, events: List[CommonPacketEvent]) -> Dict[str, Any]:
        """Process a synchronous burst (used for instant scenario demo & tests)."""
        if not events:
            return {"processed": 0, "threats": 0, "incidents": 0}
        return self._process_batch(events)

    def _run(self) -> None:
        buffer: List[CommonPacketEvent] = []
        last_flush = time.monotonic()

        while not self._stop_event.is_set():
            try:
                evt = self.queue.get(timeout=0.25)
                buffer.append(evt)
            except queue.Empty:
                pass

            now = time.monotonic()
            if buffer and (len(buffer) >= self.batch_size or (now - last_flush) >= self.flush_interval):
                batch = buffer
                buffer = []
                last_flush = now
                try:
                    self._process_batch(batch)
                except Exception as exc:
                    print(f"[pipeline] batch error: {exc}")

        if buffer:
            try:
                self._process_batch(buffer)
            except Exception as exc:
                print(f"[pipeline] final flush error: {exc}")

    def _process_batch(self, events: List[CommonPacketEvent]) -> Dict[str, Any]:
        db = SessionLocal()
        threats_created = 0
        incidents_created = 0
        ws_events: List[Dict[str, Any]] = []
        ws_threats: List[Dict[str, Any]] = []
        ws_incidents: List[Dict[str, Any]] = []

        try:
            # Group into flows by (src_ip, dst_ip, protocol, mode)
            flows: Dict[Tuple[str, str, str, str], _FlowBucket] = {}
            device_cache: Dict[str, Device] = {}

            # Preload existing devices referenced in batch
            ips = list({e.src_ip for e in events} | {e.dst_ip for e in events})
            existing_devices = db.query(Device).filter(Device.ip_address.in_(ips)).all()
            for dev in existing_devices:
                device_cache[dev.ip_address] = dev
                if dev.is_isolated:
                    self.mark_isolated(dev.ip_address, True)

            def ensure_device(ip: str, hostname: Optional[str], role: Optional[str], mode: str, ts: datetime) -> Device:
                dev = device_cache.get(ip)
                if dev is None:
                    dev = Device(
                        ip_address=ip,
                        hostname=hostname or f"host-{ip.split('.')[-1]}",
                        device_role=role or "endpoint",
                        mode=mode,
                        status="normal",
                        first_seen=ts,
                        last_seen=ts,
                        bytes_in=0,
                        bytes_out=0,
                        packet_count=0,
                        threat_count=0,
                        risk_score=0.0,
                    )
                    db.add(dev)
                    db.flush()
                    device_cache[ip] = dev
                else:
                    if ts > (dev.last_seen if dev.last_seen.tzinfo else dev.last_seen.replace(tzinfo=timezone.utc)):
                        dev.last_seen = ts
                    if hostname and dev.hostname.startswith("host-"):
                        dev.hostname = hostname
                return dev

            event_rows: List[NetworkEvent] = []
            for evt in events:
                # Track simulated isolation: drop traffic from isolated device in sim mode
                if evt.mode == "simulation" and self.is_isolated(evt.src_ip):
                    continue

                src_dev = ensure_device(evt.src_ip, evt.src_hostname, evt.src_role, evt.mode, evt.timestamp)
                dst_dev = ensure_device(evt.dst_ip, evt.dst_hostname, evt.dst_role, evt.mode, evt.timestamp)
                src_dev.bytes_out = (src_dev.bytes_out or 0) + evt.packet_size
                src_dev.packet_count = (src_dev.packet_count or 0) + 1
                dst_dev.bytes_in = (dst_dev.bytes_in or 0) + evt.packet_size

                key = (evt.src_ip, evt.dst_ip, evt.protocol, evt.mode)
                bucket = flows.get(key)
                if bucket is None:
                    bucket = _FlowBucket(evt)
                    flows[key] = bucket
                else:
                    bucket.add(evt)

                row = NetworkEvent(
                    event_uid=evt.event_uid,
                    timestamp=evt.timestamp,
                    mode=evt.mode,
                    src_ip=evt.src_ip,
                    dst_ip=evt.dst_ip,
                    src_port=evt.src_port,
                    dst_port=evt.dst_port,
                    protocol=evt.protocol,
                    packet_size=evt.packet_size,
                    tcp_flags=evt.tcp_flags or None,
                    direction=evt.direction,
                    scenario_tag=evt.scenario_tag,
                    is_suspicious=False,
                    meta_json=evt.meta or {},
                )
                event_rows.append(row)
                if len(ws_events) < 25:
                    ws_events.append(evt.to_dict())

            # Detect threats per flow & upsert Connections + NetworkFlows
            flow_threat_keys: Dict[Tuple[str, str, str, str], str] = {}
            for key, bucket in flows.items():
                features = bucket.to_features()
                flow_uid = make_uid("FLW")
                flow_row = NetworkFlow(
                    flow_uid=flow_uid,
                    mode=bucket.mode,
                    src_ip=bucket.src_ip,
                    dst_ip=bucket.dst_ip,
                    protocol=bucket.protocol,
                    window_start=bucket.start,
                    window_end=bucket.end,
                    duration_sec=features["duration_sec"],
                    total_packets=int(features["total_packets"]),
                    total_bytes=int(features["total_bytes"]),
                    packets_per_sec=features["packets_per_sec"],
                    bytes_per_sec=features["bytes_per_sec"],
                    dst_port_diversity=int(features["dst_port_diversity"]),
                    connection_freq=features["connection_freq"],
                    failed_conn_ratio=features["failed_conn_ratio"],
                    avg_packet_size=features["avg_packet_size"],
                    syn_ratio=features["syn_ratio"],
                    features_json=features,
                )
                db.add(flow_row)

                # Hybrid AI/ML Detection
                repeat_count = self._recent_threats_by_ip[bucket.src_ip]
                result = detection_engine.detect(features, repeat_events=repeat_count)

                # Upsert connection edge
                conn = (
                    db.query(Connection)
                    .filter(
                        Connection.src_ip == bucket.src_ip,
                        Connection.dst_ip == bucket.dst_ip,
                        Connection.protocol == bucket.protocol,
                        Connection.mode == bucket.mode,
                    )
                    .first()
                )
                if conn is None:
                    conn = Connection(
                        src_ip=bucket.src_ip,
                        dst_ip=bucket.dst_ip,
                        protocol=bucket.protocol,
                        mode=bucket.mode,
                        packet_count=bucket.packets,
                        byte_count=bucket.bytes,
                        unique_ports=len(bucket.dst_ports),
                        risk_score=result["risk_score"],
                        is_suspicious=result["is_threat"],
                        first_seen=bucket.start,
                        last_seen=bucket.end,
                    )
                    db.add(conn)
                else:
                    conn.packet_count = (conn.packet_count or 0) + bucket.packets
                    conn.byte_count = (conn.byte_count or 0) + bucket.bytes
                    conn.unique_ports = max(conn.unique_ports or 1, len(bucket.dst_ports))
                    conn.risk_score = max(conn.risk_score or 0.0, result["risk_score"])
                    conn.is_suspicious = bool(conn.is_suspicious or result["is_threat"])
                    conn.last_seen = bucket.end

                src_dev = device_cache[bucket.src_ip]
                if result["is_threat"]:
                    flow_threat_keys[key] = flow_uid
                    self._recent_threats_by_ip[bucket.src_ip] = min(20, repeat_count + 1)

                    # Find or create open incident for grouping related threats (same src_ip + category within 2h)
                    cutoff = datetime.now(timezone.utc) - timedelta(hours=2)
                    incident = (
                        db.query(Incident)
                        .filter(
                            Incident.primary_src_ip == bucket.src_ip,
                            Incident.threat_category == result["threat_category"],
                            Incident.status.in_(["new", "investigating"]),
                            Incident.updated_at >= cutoff,
                        )
                        .order_by(Incident.updated_at.desc())
                        .first()
                    )
                    if incident is None:
                        incident_uid = make_uid("INC")
                        incident = Incident(
                            incident_uid=incident_uid,
                            title=f"{result['threat_category']} detected from {bucket.src_ip}",
                            description=result["explanation"],
                            mode=bucket.mode,
                            severity=result["severity"],
                            status="new",
                            threat_category=result["threat_category"],
                            risk_score=result["risk_score"],
                            primary_src_ip=bucket.src_ip,
                            affected_ips=[bucket.src_ip, bucket.dst_ip],
                            event_count=1,
                            evidence_summary=result["evidence"],
                            created_at=bucket.end,
                            updated_at=bucket.end,
                        )
                        db.add(incident)
                        db.flush()
                        incidents_created += 1
                        ws_incidents.append(
                            {
                                "incident_uid": incident.incident_uid,
                                "title": incident.title,
                                "severity": incident.severity,
                                "risk_score": incident.risk_score,
                                "primary_src_ip": incident.primary_src_ip,
                                "threat_category": incident.threat_category,
                            }
                        )
                    else:
                        incident.event_count = (incident.event_count or 0) + 1
                        incident.risk_score = max(incident.risk_score or 0.0, result["risk_score"])
                        incident.severity = score_to_severity(incident.risk_score)
                        affected = set(incident.affected_ips or [])
                        affected.add(bucket.dst_ip)
                        incident.affected_ips = sorted(affected)
                        incident.updated_at = bucket.end
                        incident.evidence_summary = result["evidence"]

                    threat_row = ThreatDetection(
                        event_uid=make_uid("THR"),
                        timestamp=bucket.end,
                        mode=bucket.mode,
                        src_ip=bucket.src_ip,
                        dst_ip=bucket.dst_ip,
                        protocol=bucket.protocol,
                        source_device_id=src_dev.id,
                        incident_id=incident.id,
                        threat_category=result["threat_category"],
                        severity=result["severity"],
                        risk_score=result["risk_score"],
                        detection_method=result["detection_method"],
                        model_prediction=result["model_prediction"],
                        ml_confidence=result["ml_confidence"],
                        anomaly_score=result["anomaly_score"],
                        is_anomaly=result["is_anomaly"],
                        triggered_rules=result["triggered_rules"],
                        evidence_json=result["evidence"],
                        explanation=result["explanation"],
                        status="open",
                    )
                    db.add(threat_row)
                    threats_created += 1

                    # Update device risk & status
                    src_dev.threat_count = (src_dev.threat_count or 0) + 1
                    src_dev.risk_score = round(max(src_dev.risk_score or 0.0, result["risk_score"]), 1)
                    if not src_dev.is_isolated:
                        if src_dev.risk_score >= 65:
                            src_dev.status = "high_risk"
                        elif src_dev.risk_score >= 30:
                            src_dev.status = "suspicious"

                    ws_threats.append(
                        {
                            "event_uid": threat_row.event_uid,
                            "src_ip": threat_row.src_ip,
                            "dst_ip": threat_row.dst_ip,
                            "threat_category": threat_row.threat_category,
                            "severity": threat_row.severity,
                            "risk_score": threat_row.risk_score,
                            "detection_method": threat_row.detection_method,
                        }
                    )
                else:
                    # Gradual slight risk decay when clean traffic observed
                    if not src_dev.is_isolated and (src_dev.risk_score or 0.0) > 0:
                        src_dev.risk_score = round(max(0.0, src_dev.risk_score - 0.5), 1)

            # Mark suspicious events in batch
            for row in event_rows:
                k = (row.src_ip, row.dst_ip, row.protocol, row.mode)
                if k in flow_threat_keys:
                    row.is_suspicious = True
                    row.flow_id = flow_threat_keys[k]
            if event_rows:
                db.add_all(event_rows)

            if incidents_created > 0:
                db.add(
                    AuditLog(
                        actor="detection-engine",
                        action="incident_auto_created",
                        target=f"{incidents_created} incident(s)",
                        severity="warning",
                        details_json={"threats_created": threats_created},
                    )
                )

            db.commit()
            self.processed_count += len(event_rows)
            self.threat_count += threats_created

            if ws_events:
                ws_manager.enqueue("events", ws_events)
            if ws_threats:
                ws_manager.enqueue("threats", ws_threats)
            if ws_incidents:
                ws_manager.enqueue("incidents", ws_incidents)

            return {
                "processed": len(event_rows),
                "threats": threats_created,
                "incidents": incidents_created,
            }
        except Exception:
            db.rollback()
            raise
        finally:
            db.close()

    def clear_runtime_counters(self) -> None:
        self._recent_threats_by_ip.clear()
        self._isolated_ips.clear()


event_pipeline = NetworkEventPipeline()
