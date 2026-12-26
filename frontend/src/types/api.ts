export interface SystemStatus {
  app: string
  env: string
  mode: 'live' | 'simulation' | 'idle'
  monitoring_running: boolean
  simulation_running: boolean
  low_resource_mode: boolean
  database_dialect: string
  models_trained: number
  models_total: number
  ml_engine_loaded: boolean
  pipeline_queue_size: number
  pipeline_queue_max: number
  events_processed: number
  events_dropped: number
  ws_clients: number
  llm_configured: boolean
  uptime_sec: number
}

export interface NetworkEventItem {
  id: number
  event_uid: string
  timestamp: string
  mode: string
  src_ip: string
  dst_ip: string
  src_port: number
  dst_port: number
  protocol: string
  packet_size: number
  tcp_flags: string | null
  direction: string
  scenario_tag: string | null
  flow_id: string | null
  is_suspicious: boolean
}

export interface DeviceItem {
  id: number
  ip_address: string
  hostname: string
  device_role: string
  mode: string
  status: string
  is_isolated: boolean
  is_blocked: boolean
  risk_score: number
  bytes_in: number
  bytes_out: number
  packet_count: number
  threat_count: number
  first_seen: string
  last_seen: string
}

export interface ThreatItem {
  id: number
  event_uid: string
  timestamp: string
  mode: string
  src_ip: string
  dst_ip: string
  protocol: string
  source_device_id: number | null
  incident_id: number | null
  threat_category: string
  severity: string
  risk_score: number
  detection_method: string
  model_prediction: string | null
  ml_confidence: number | null
  anomaly_score: number | null
  is_anomaly: boolean
  triggered_rules: Array<{
    rule_id: string
    name: string
    severity: string
    metric: string
    value: number
    threshold: number
    explanation: string
  }>
  evidence_json: {
    features?: Record<string, number>
    score_breakdown?: Record<string, number>
    rf_probabilities?: Record<string, number>
    if_decision?: number | null
    models_loaded?: { random_forest: boolean; isolation_forest: boolean }
  }
  explanation: string
  status: string
}

export interface IncidentItem {
  id: number
  incident_uid: string
  title: string
  description: string
  mode: string
  severity: string
  status: string
  threat_category: string
  risk_score: number
  primary_src_ip: string
  affected_ips: string[]
  event_count: number
  evidence_summary: Record<string, unknown>
  created_at: string
  updated_at: string
  resolved_at: string | null
}

export interface IncidentDetail extends IncidentItem {
  notes: Array<{ id: number; incident_id: number; author: string; content: string; created_at: string }>
  threats: ThreatItem[]
  responses: ResponseActionItem[]
}

export interface ResponseActionItem {
  id: number
  action_uid: string
  action_type: string
  mode: string
  target_ip: string
  device_id: number | null
  incident_id: number | null
  executed_by: string
  status: string
  reason: string
  risk_before: number | null
  risk_after: number | null
  details_json: Record<string, unknown> | null
  created_at: string
}

export interface RecommendationItem {
  device_id: number
  ip_address: string
  hostname: string
  role: string
  mode: string
  risk_score: number
  status: string
  is_isolated: boolean
  is_blocked: boolean
  threat_count: number
  top_category: string
  reason: string
  recommended_action: string
  incident_id: number | null
  incident_uid: string | null
  live_guard: boolean
}

export interface ModelMetric {
  id: number
  accuracy: number | null
  precision: number | null
  recall: number | null
  f1_score: number | null
  false_positive_rate: number | null
  avg_latency_ms: number | null
  confusion_matrix: { labels: string[]; matrix: number[][] } | null
  class_report: Record<string, { precision: number; recall: number; 'f1-score': number; support: number }> | null
  classification_dist: Record<string, number> | null
  notes: string | null
  evaluated_at: string
}

export interface ModelMeta {
  id: number
  model_key: string
  model_name: string
  model_type: string
  status: string
  version: string
  dataset_name: string | null
  dataset_samples: number | null
  feature_names: string[]
  classes: string[]
  hyperparameters: Record<string, unknown>
  trained_at: string | null
  latest_metric: ModelMetric | null
}

export interface DetectionRuleItem {
  id: number
  rule_id: string
  name: string
  description: string
  category: string
  severity: string
  metric: string
  operator: string
  threshold: number
  enabled: boolean
  explanation_template: string
}

export interface OverviewData {
  security_score: number
  total_devices: number
  active_connections: number
  total_events: number
  total_bytes: number
  inbound_bytes: number
  outbound_bytes: number
  internal_bytes: number
  total_threats: number
  critical_incidents: number
  open_incidents: number
  risk_distribution: Record<string, number>
  monitoring_mode: string
  network_health: string
  recent_events: Array<{
    id: number
    event_uid: string
    timestamp: string
    src_ip: string
    dst_ip: string
    threat_category: string
    severity: string
    risk_score: number
    detection_method: string
    status: string
  }>
}
