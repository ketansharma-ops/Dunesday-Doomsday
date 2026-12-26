from datetime import datetime
from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field, ConfigDict


class ORMBase(BaseModel):
    model_config = ConfigDict(from_attributes=True)


# --- System ---
class HealthResponse(BaseModel):
    status: str
    app: str
    version: str
    database: str
    database_dialect: str
    uptime_sec: float
    timestamp: datetime


class NetworkInterfaceInfo(BaseModel):
    name: str
    description: str
    ip: Optional[str] = None
    is_loopback: bool = False
    is_up: bool = True


# --- Monitoring ---
class MonitoringStartRequest(BaseModel):
    mode: Literal["live", "simulation"] = "simulation"
    interface: Optional[str] = None


class EventOut(ORMBase):
    id: int
    event_uid: str
    timestamp: datetime
    mode: str
    src_ip: str
    dst_ip: str
    src_port: int
    dst_port: int
    protocol: str
    packet_size: int
    tcp_flags: Optional[str] = None
    direction: str
    scenario_tag: Optional[str] = None
    flow_id: Optional[str] = None
    is_suspicious: bool


class PaginatedEvents(BaseModel):
    items: List[EventOut]
    total: int
    page: int
    page_size: int


# --- Devices ---
class DeviceOut(ORMBase):
    id: int
    ip_address: str
    mac_address: Optional[str] = None
    hostname: str
    device_role: str
    os_hint: Optional[str] = None
    mode: str
    status: str
    is_isolated: bool
    is_blocked: bool
    risk_score: float
    bytes_in: int
    bytes_out: int
    packet_count: int
    threat_count: int
    first_seen: datetime
    last_seen: datetime
    meta_json: Optional[Dict[str, Any]] = None


class ConnectionOut(ORMBase):
    id: int
    src_ip: str
    dst_ip: str
    protocol: str
    mode: str
    packet_count: int
    byte_count: int
    unique_ports: int
    risk_score: float
    is_suspicious: bool
    first_seen: datetime
    last_seen: datetime


# --- Threats ---
class ThreatOut(ORMBase):
    id: int
    event_uid: str
    timestamp: datetime
    mode: str
    src_ip: str
    dst_ip: str
    protocol: str
    source_device_id: Optional[int] = None
    incident_id: Optional[int] = None
    threat_category: str
    severity: str
    risk_score: float
    detection_method: str
    model_prediction: Optional[str] = None
    ml_confidence: Optional[float] = None
    anomaly_score: Optional[float] = None
    is_anomaly: bool
    triggered_rules: List[Any] = Field(default_factory=list)
    evidence_json: Dict[str, Any] = Field(default_factory=dict)
    explanation: str
    status: str


class PaginatedThreats(BaseModel):
    items: List[ThreatOut]
    total: int
    page: int
    page_size: int


# --- Incidents ---
class IncidentNoteOut(ORMBase):
    id: int
    incident_id: int
    author: str
    content: str
    created_at: datetime


class IncidentNoteCreate(BaseModel):
    author: str = Field(default="soc-analyst", max_length=64)
    content: str = Field(min_length=1, max_length=2000)


class IncidentUpdate(BaseModel):
    status: Optional[Literal["new", "investigating", "contained", "resolved", "false_positive"]] = None
    severity: Optional[Literal["critical", "high", "medium", "low"]] = None


class IncidentOut(ORMBase):
    id: int
    incident_uid: str
    title: str
    description: str
    mode: str
    severity: str
    status: str
    threat_category: str
    risk_score: float
    primary_src_ip: str
    affected_ips: List[str] = Field(default_factory=list)
    event_count: int
    evidence_summary: Dict[str, Any] = Field(default_factory=dict)
    created_at: datetime
    updated_at: datetime
    resolved_at: Optional[datetime] = None


class IncidentDetail(IncidentOut):
    notes: List[IncidentNoteOut] = Field(default_factory=list)
    threats: List[ThreatOut] = Field(default_factory=list)
    responses: List["ResponseActionOut"] = Field(default_factory=list)


class PaginatedIncidents(BaseModel):
    items: List[IncidentOut]
    total: int
    page: int
    page_size: int


# --- Responses ---
class ResponseActionRequest(BaseModel):
    target_ip: str = Field(min_length=3, max_length=64)
    incident_id: Optional[int] = None
    reason: str = Field(default="Analyst-authorized containment", max_length=500)
    actor: str = Field(default="soc-admin", max_length=64)
    confirm_live: bool = False


class ResponseActionOut(ORMBase):
    id: int
    action_uid: str
    action_type: str
    mode: str
    target_ip: str
    device_id: Optional[int] = None
    incident_id: Optional[int] = None
    executed_by: str
    status: str
    reason: str
    risk_before: Optional[float] = None
    risk_after: Optional[float] = None
    details_json: Optional[Dict[str, Any]] = None
    created_at: datetime


# --- Simulation ---
class SimulationDeviceCreate(BaseModel):
    ip_address: str = Field(min_length=7, max_length=64)
    hostname: str = Field(min_length=2, max_length=128)
    role: str = Field(default="workstation", max_length=64)
    subnet: str = Field(default="10.0.1.0/24", max_length=32)
    connected_to: List[str] = Field(default_factory=list)
    pos_x: float = 0.0
    pos_y: float = 0.0


class SimulationScenarioRequest(BaseModel):
    scenario: Literal["normal", "port_scan", "dos_flood", "brute_force", "suspicious_comm", "compromised_device"]
    intensity: float = Field(default=1.0, ge=0.2, le=5.0)
    speed: float = Field(default=1.0, ge=0.25, le=4.0)
    source_ip: Optional[str] = None
    target_ip: Optional[str] = None
    burst_count: Optional[int] = Field(default=None, ge=1, le=200)


class SimulationStartRequest(BaseModel):
    scenario: str = "normal"
    intensity: float = Field(default=1.0, ge=0.2, le=5.0)
    speed: float = Field(default=1.0, ge=0.25, le=4.0)


class WhatIfRequest(BaseModel):
    action: Literal["isolate_device", "multi_compromise", "traffic_surge", "ignore_threat"]
    target_ip: Optional[str] = None
    multiplier: float = Field(default=3.0, ge=1.2, le=10.0)


# --- Rules ---
class RuleOut(ORMBase):
    id: int
    rule_id: str
    name: str
    description: str
    category: str
    severity: str
    metric: str
    operator: str
    threshold: float
    enabled: bool
    explanation_template: str


class RuleUpdate(BaseModel):
    threshold: Optional[float] = None
    enabled: Optional[bool] = None
    severity: Optional[Literal["critical", "high", "medium", "low"]] = None


# --- Models ---
class ModelMetricOut(ORMBase):
    id: int
    accuracy: Optional[float] = None
    precision: Optional[float] = None
    recall: Optional[float] = None
    f1_score: Optional[float] = None
    false_positive_rate: Optional[float] = None
    avg_latency_ms: Optional[float] = None
    confusion_matrix: Optional[Dict[str, Any]] = None
    class_report: Optional[Dict[str, Any]] = None
    classification_dist: Optional[Dict[str, Any]] = None
    notes: Optional[str] = None
    evaluated_at: datetime


class ModelMetadataOut(ORMBase):
    id: int
    model_key: str
    model_name: str
    model_type: str
    status: str
    version: str
    dataset_name: Optional[str] = None
    dataset_samples: Optional[int] = None
    feature_names: List[str] = Field(default_factory=list)
    classes: List[str] = Field(default_factory=list)
    hyperparameters: Dict[str, Any] = Field(default_factory=dict)
    trained_at: Optional[datetime] = None
    latest_metric: Optional[ModelMetricOut] = None


class ModelTrainRequest(BaseModel):
    dataset_path: Optional[str] = None
    sample_count: int = Field(default=2400, ge=400, le=10000)


# --- Assistant ---
class AssistantQueryRequest(BaseModel):
    query: str = Field(min_length=2, max_length=1000)
    context_ip: Optional[str] = None
    context_incident_id: Optional[int] = None


class AssistantQueryResponse(BaseModel):
    answer: str
    engine: str
    intent: str
    evidence: List[Dict[str, Any]] = Field(default_factory=list)
    suggested_questions: List[str] = Field(default_factory=list)
    timestamp: datetime


# --- Agent ingest (Hybrid Mode) ---
class AgentBatchPayload(BaseModel):
    agent_id: str
    events: List[Dict[str, Any]]


IncidentDetail.model_rebuild()
