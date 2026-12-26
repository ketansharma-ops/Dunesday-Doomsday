from backend.app.db.session import Base
from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    JSON,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship

from backend.app.db.session import utcnow


class Device(Base):
    __tablename__ = "devices"

    id = Column(Integer, primary_key=True, autoincrement=True)
    ip_address = Column(String(64), nullable=False, unique=True, index=True)
    mac_address = Column(String(32), nullable=True)
    hostname = Column(String(128), nullable=False, default="unknown-host")
    device_role = Column(String(64), nullable=False, default="endpoint")
    os_hint = Column(String(64), nullable=True)
    mode = Column(String(16), nullable=False, default="simulation", index=True)  # live | simulation
    status = Column(String(24), nullable=False, default="normal", index=True)  # normal | suspicious | high_risk | isolated | offline
    is_isolated = Column(Boolean, nullable=False, default=False)
    is_blocked = Column(Boolean, nullable=False, default=False)
    risk_score = Column(Float, nullable=False, default=0.0, index=True)
    bytes_in = Column(Integer, nullable=False, default=0)
    bytes_out = Column(Integer, nullable=False, default=0)
    packet_count = Column(Integer, nullable=False, default=0)
    threat_count = Column(Integer, nullable=False, default=0)
    first_seen = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    last_seen = Column(DateTime(timezone=True), nullable=False, default=utcnow, index=True)
    meta_json = Column(JSON, nullable=True, default=dict)

    source_threats = relationship("ThreatDetection", foreign_keys="ThreatDetection.source_device_id", back_populates="source_device")
    response_actions = relationship("ResponseAction", back_populates="device")


class NetworkEvent(Base):
    __tablename__ = "network_events"

    id = Column(Integer, primary_key=True, autoincrement=True)
    event_uid = Column(String(40), nullable=False, unique=True, index=True)
    timestamp = Column(DateTime(timezone=True), nullable=False, default=utcnow, index=True)
    mode = Column(String(16), nullable=False, default="simulation", index=True)
    src_ip = Column(String(64), nullable=False, index=True)
    dst_ip = Column(String(64), nullable=False, index=True)
    src_port = Column(Integer, nullable=False, default=0)
    dst_port = Column(Integer, nullable=False, default=0, index=True)
    protocol = Column(String(16), nullable=False, default="TCP", index=True)
    packet_size = Column(Integer, nullable=False, default=0)
    tcp_flags = Column(String(24), nullable=True)
    direction = Column(String(16), nullable=False, default="internal")  # inbound | outbound | internal
    scenario_tag = Column(String(48), nullable=True)
    flow_id = Column(String(64), nullable=True, index=True)
    is_suspicious = Column(Boolean, nullable=False, default=False, index=True)
    meta_json = Column(JSON, nullable=True, default=dict)

    __table_args__ = (
        Index("ix_events_mode_ts", "mode", "timestamp"),
        Index("ix_events_src_dst_ts", "src_ip", "dst_ip", "timestamp"),
    )


class NetworkFlow(Base):
    __tablename__ = "network_flows"

    id = Column(Integer, primary_key=True, autoincrement=True)
    flow_uid = Column(String(64), nullable=False, unique=True, index=True)
    mode = Column(String(16), nullable=False, default="simulation", index=True)
    src_ip = Column(String(64), nullable=False, index=True)
    dst_ip = Column(String(64), nullable=False, index=True)
    protocol = Column(String(16), nullable=False, default="TCP")
    window_start = Column(DateTime(timezone=True), nullable=False, default=utcnow, index=True)
    window_end = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    duration_sec = Column(Float, nullable=False, default=0.0)
    total_packets = Column(Integer, nullable=False, default=0)
    total_bytes = Column(Integer, nullable=False, default=0)
    packets_per_sec = Column(Float, nullable=False, default=0.0)
    bytes_per_sec = Column(Float, nullable=False, default=0.0)
    dst_port_diversity = Column(Integer, nullable=False, default=1)
    connection_freq = Column(Float, nullable=False, default=0.0)
    failed_conn_ratio = Column(Float, nullable=False, default=0.0)
    avg_packet_size = Column(Float, nullable=False, default=0.0)
    syn_ratio = Column(Float, nullable=False, default=0.0)
    features_json = Column(JSON, nullable=True, default=dict)


class Connection(Base):
    __tablename__ = "connections"

    id = Column(Integer, primary_key=True, autoincrement=True)
    src_ip = Column(String(64), nullable=False, index=True)
    dst_ip = Column(String(64), nullable=False, index=True)
    protocol = Column(String(16), nullable=False, default="TCP")
    mode = Column(String(16), nullable=False, default="simulation", index=True)
    packet_count = Column(Integer, nullable=False, default=0)
    byte_count = Column(Integer, nullable=False, default=0)
    unique_ports = Column(Integer, nullable=False, default=1)
    risk_score = Column(Float, nullable=False, default=0.0)
    is_suspicious = Column(Boolean, nullable=False, default=False, index=True)
    first_seen = Column(DateTime(timezone=True), nullable=False, default=utcnow)
    last_seen = Column(DateTime(timezone=True), nullable=False, default=utcnow, index=True)

    __table_args__ = (
        UniqueConstraint("src_ip", "dst_ip", "protocol", "mode", name="uq_connection_edge"),
    )


class ThreatDetection(Base):
    __tablename__ = "threat_detections"

    id = Column(Integer, primary_key=True, autoincrement=True)
    event_uid = Column(String(40), nullable=False, unique=True, index=True)
    timestamp = Column(DateTime(timezone=True), nullable=False, default=utcnow, index=True)
    mode = Column(String(16), nullable=False, default="simulation", index=True)
    src_ip = Column(String(64), nullable=False, index=True)
    dst_ip = Column(String(64), nullable=False, index=True)
    protocol = Column(String(16), nullable=False, default="TCP")
    source_device_id = Column(Integer, ForeignKey("devices.id", ondelete="SET NULL"), nullable=True)
    incident_id = Column(Integer, ForeignKey("incidents.id", ondelete="SET NULL"), nullable=True, index=True)
    threat_category = Column(String(64), nullable=False, index=True)
    severity = Column(String(16), nullable=False, index=True)  # critical | high | medium | low | normal
    risk_score = Column(Float, nullable=False, default=0.0, index=True)
    detection_method = Column(String(64), nullable=False, default="hybrid_fusion")
    model_prediction = Column(String(64), nullable=True)
    ml_confidence = Column(Float, nullable=True)
    anomaly_score = Column(Float, nullable=True)
    is_anomaly = Column(Boolean, nullable=False, default=False)
    triggered_rules = Column(JSON, nullable=False, default=list)
    evidence_json = Column(JSON, nullable=False, default=dict)
    explanation = Column(Text, nullable=False, default="")
    status = Column(String(24), nullable=False, default="open", index=True)  # open | investigating | contained | resolved | false_positive

    source_device = relationship("Device", foreign_keys=[source_device_id], back_populates="source_threats")
    incident = relationship("Incident", back_populates="threats")

    __table_args__ = (
        Index("ix_threats_sev_ts", "severity", "timestamp"),
        Index("ix_threats_cat_ts", "threat_category", "timestamp"),
    )


class Incident(Base):
    __tablename__ = "incidents"

    id = Column(Integer, primary_key=True, autoincrement=True)
    incident_uid = Column(String(32), nullable=False, unique=True, index=True)
    title = Column(String(200), nullable=False)
    description = Column(Text, nullable=False, default="")
    mode = Column(String(16), nullable=False, default="simulation", index=True)
    severity = Column(String(16), nullable=False, default="medium", index=True)
    status = Column(String(24), nullable=False, default="new", index=True)  # new | investigating | contained | resolved | false_positive
    threat_category = Column(String(64), nullable=False, index=True)
    risk_score = Column(Float, nullable=False, default=0.0, index=True)
    primary_src_ip = Column(String(64), nullable=False, index=True)
    affected_ips = Column(JSON, nullable=False, default=list)
    event_count = Column(Integer, nullable=False, default=1)
    evidence_summary = Column(JSON, nullable=False, default=dict)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, index=True)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)
    resolved_at = Column(DateTime(timezone=True), nullable=True)

    threats = relationship("ThreatDetection", back_populates="incident")
    notes = relationship("IncidentNote", back_populates="incident", cascade="all, delete-orphan")
    responses = relationship("ResponseAction", back_populates="incident")


class IncidentNote(Base):
    __tablename__ = "incident_notes"

    id = Column(Integer, primary_key=True, autoincrement=True)
    incident_id = Column(Integer, ForeignKey("incidents.id", ondelete="CASCADE"), nullable=False, index=True)
    author = Column(String(64), nullable=False, default="analyst")
    content = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)

    incident = relationship("Incident", back_populates="notes")


class ResponseAction(Base):
    __tablename__ = "response_actions"

    id = Column(Integer, primary_key=True, autoincrement=True)
    action_uid = Column(String(32), nullable=False, unique=True, index=True)
    action_type = Column(String(32), nullable=False, index=True)  # isolate_device | release_device | block_ip | unblock_ip | contain_incident | recommend
    mode = Column(String(16), nullable=False, default="simulation")
    target_ip = Column(String(64), nullable=False, index=True)
    device_id = Column(Integer, ForeignKey("devices.id", ondelete="SET NULL"), nullable=True)
    incident_id = Column(Integer, ForeignKey("incidents.id", ondelete="SET NULL"), nullable=True)
    executed_by = Column(String(64), nullable=False, default="soc-admin")
    status = Column(String(24), nullable=False, default="executed")  # recommended | executed | simulated | cancelled | blocked_live_guard
    reason = Column(Text, nullable=False, default="")
    risk_before = Column(Float, nullable=True)
    risk_after = Column(Float, nullable=True)
    details_json = Column(JSON, nullable=True, default=dict)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, index=True)

    device = relationship("Device", back_populates="response_actions")
    incident = relationship("Incident", back_populates="responses")


class SimulationConfig(Base):
    __tablename__ = "simulation_configs"

    id = Column(Integer, primary_key=True, autoincrement=True)
    name = Column(String(96), nullable=False, unique=True)
    active_scenario = Column(String(48), nullable=False, default="normal")
    intensity = Column(Float, nullable=False, default=1.0)
    speed = Column(Float, nullable=False, default=1.0)
    is_running = Column(Boolean, nullable=False, default=False)
    config_json = Column(JSON, nullable=False, default=dict)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)


class SimulationDevice(Base):
    __tablename__ = "simulation_devices"

    id = Column(Integer, primary_key=True, autoincrement=True)
    ip_address = Column(String(64), nullable=False, unique=True, index=True)
    hostname = Column(String(128), nullable=False)
    role = Column(String(64), nullable=False, default="workstation")
    subnet = Column(String(32), nullable=False, default="10.0.1.0/24")
    is_compromised = Column(Boolean, nullable=False, default=False)
    is_isolated = Column(Boolean, nullable=False, default=False)
    is_online = Column(Boolean, nullable=False, default=True)
    pos_x = Column(Float, nullable=False, default=0.0)
    pos_y = Column(Float, nullable=False, default=0.0)
    connected_to = Column(JSON, nullable=False, default=list)
    created_at = Column(DateTime(timezone=True), nullable=False, default=utcnow)


class DetectionRule(Base):
    __tablename__ = "detection_rules"

    id = Column(Integer, primary_key=True, autoincrement=True)
    rule_id = Column(String(32), nullable=False, unique=True, index=True)
    name = Column(String(128), nullable=False)
    description = Column(Text, nullable=False)
    category = Column(String(64), nullable=False)
    severity = Column(String(16), nullable=False)
    metric = Column(String(64), nullable=False)
    operator = Column(String(8), nullable=False, default=">=")
    threshold = Column(Float, nullable=False)
    enabled = Column(Boolean, nullable=False, default=True)
    explanation_template = Column(Text, nullable=False)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)


class ModelMetadata(Base):
    __tablename__ = "model_metadata"

    id = Column(Integer, primary_key=True, autoincrement=True)
    model_key = Column(String(64), nullable=False, unique=True, index=True)
    model_name = Column(String(128), nullable=False)
    model_type = Column(String(64), nullable=False)
    status = Column(String(24), nullable=False, default="not_trained")  # trained | training | not_trained | error
    version = Column(String(32), nullable=False, default="1.0.0")
    dataset_name = Column(String(128), nullable=True)
    dataset_samples = Column(Integer, nullable=True)
    feature_names = Column(JSON, nullable=False, default=list)
    classes = Column(JSON, nullable=False, default=list)
    artifact_path = Column(String(256), nullable=True)
    hyperparameters = Column(JSON, nullable=False, default=dict)
    trained_at = Column(DateTime(timezone=True), nullable=True)
    updated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, onupdate=utcnow)

    metrics = relationship("ModelMetric", back_populates="model", cascade="all, delete-orphan")


class ModelMetric(Base):
    __tablename__ = "model_metrics"

    id = Column(Integer, primary_key=True, autoincrement=True)
    model_id = Column(Integer, ForeignKey("model_metadata.id", ondelete="CASCADE"), nullable=False, index=True)
    accuracy = Column(Float, nullable=True)
    precision = Column(Float, nullable=True)
    recall = Column(Float, nullable=True)
    f1_score = Column(Float, nullable=True)
    false_positive_rate = Column(Float, nullable=True)
    avg_latency_ms = Column(Float, nullable=True)
    confusion_matrix = Column(JSON, nullable=True)
    class_report = Column(JSON, nullable=True)
    classification_dist = Column(JSON, nullable=True)
    notes = Column(Text, nullable=True)
    evaluated_at = Column(DateTime(timezone=True), nullable=False, default=utcnow, index=True)

    model = relationship("ModelMetadata", back_populates="metrics")


class AuditLog(Base):
    __tablename__ = "audit_logs"

    id = Column(Integer, primary_key=True, autoincrement=True)
    timestamp = Column(DateTime(timezone=True), nullable=False, default=utcnow, index=True)
    actor = Column(String(64), nullable=False, default="system")
    action = Column(String(64), nullable=False, index=True)
    target = Column(String(128), nullable=True)
    severity = Column(String(16), nullable=False, default="info")
    details_json = Column(JSON, nullable=True, default=dict)
