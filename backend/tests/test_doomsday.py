import os
import pytest

# Use isolated in-memory/temp SQLite DB for deterministic unit/integration tests
os.environ["DATABASE_URL"] = "sqlite:///./test_doomsday.db"
os.environ["DATABASE_URL_UNPOOLED"] = "sqlite:///./test_doomsday.db"

from fastapi.testclient import TestClient  # noqa: E402
from backend.app.main import app  # noqa: E402
from backend.app.db.session import Base, engine, SessionLocal  # noqa: E402
from backend.app.ml.rules import DEFAULT_RULES, evaluate_rules  # noqa: E402
from backend.app.ml.engine import detection_engine  # noqa: E402
from backend.app.services.seeder import ensure_model_registry, seed_rules  # noqa: E402
from backend.app.simulation.engine import simulator  # noqa: E402


@pytest.fixture(scope="module")
def client():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_rules(db)
        ensure_model_registry(db)
    finally:
        db.close()
    simulator.ensure_default_devices()

    with TestClient(app) as c:
        yield c

    Base.metadata.drop_all(bind=engine)
    if os.path.exists("test_doomsday.db"):
        try:
            os.remove("test_doomsday.db")
        except Exception:
            pass


def test_health_and_system_status(client):
    r = client.get("/api/health")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "ok"
    assert body["database"] == "ok"

    s = client.get("/api/system/status")
    assert s.status_code == 200
    assert s.json()["app"] == "DOOMSDAY"


def test_rule_based_detection_triggers_correctly():
    scan_features = {
        "duration_sec": 2.0,
        "total_packets": 35.0,
        "total_bytes": 2400.0,
        "packets_per_sec": 17.5,
        "bytes_per_sec": 1200.0,
        "dst_port_diversity": 18.0,
        "connection_freq": 32.0,
        "failed_conn_ratio": 0.3,
        "avg_packet_size": 68.0,
        "syn_ratio": 0.85,
    }
    triggered = evaluate_rules(scan_features, DEFAULT_RULES)
    ids = {r["rule_id"] for r in triggered}
    assert "R-001" in ids  # Port Scan Burst
    assert "R-003" in ids  # Rapid Connection Frequency
    assert "R-005" in ids  # SYN Flood Ratio


def test_hybrid_detection_distinguishes_benign_vs_attack():
    benign = {
        "duration_sec": 4.0,
        "total_packets": 10.0,
        "total_bytes": 4800.0,
        "packets_per_sec": 2.5,
        "bytes_per_sec": 1200.0,
        "dst_port_diversity": 1.0,
        "connection_freq": 3.0,
        "failed_conn_ratio": 0.0,
        "avg_packet_size": 480.0,
        "syn_ratio": 0.1,
    }
    dos = {
        "duration_sec": 1.5,
        "total_packets": 450.0,
        "total_bytes": 540000.0,
        "packets_per_sec": 300.0,
        "bytes_per_sec": 360000.0,
        "dst_port_diversity": 1.0,
        "connection_freq": 90.0,
        "failed_conn_ratio": 0.5,
        "avg_packet_size": 1200.0,
        "syn_ratio": 0.92,
    }
    b_res = detection_engine.detect(benign)
    d_res = detection_engine.detect(dos)
    assert d_res["is_threat"] is True
    assert d_res["risk_score"] > b_res["risk_score"]
    assert 0.0 <= b_res["risk_score"] <= 100.0
    assert 0.0 <= d_res["risk_score"] <= 100.0


def test_end_to_end_compromised_device_workflow(client):
    # 1. Reset clean twin
    r = client.post("/api/simulation/reset")
    assert r.status_code == 200
    assert r.json()["status"] == "reset"

    # 2. Generate normal traffic
    n = client.post("/api/simulation/scenarios", json={"scenario": "normal", "intensity": 1.0, "burst_count": 8})
    assert n.status_code == 200
    assert n.json()["generated"] == 8

    # 3. Trigger port scan ("THE COMPROMISED DEVICE")
    a = client.post(
        "/api/simulation/scenarios",
        json={"scenario": "compromised_device", "intensity": 1.4, "source_ip": "10.0.1.66", "target_ip": "10.0.1.12"},
    )
    assert a.status_code == 200
    res = a.json()
    assert res["threats"] >= 1
    assert res["incidents"] >= 1

    # 4. Verify analytics reflects real threat
    ov = client.get("/api/analytics/overview").json()
    assert ov["total_threats"] >= 1
    assert ov["open_incidents"] >= 1

    # 5. Open incident & add note
    incs = client.get("/api/incidents").json()["items"]
    inc_id = incs[0]["id"]
    detail = client.get(f"/api/incidents/{inc_id}")
    assert detail.status_code == 200
    note = client.post(f"/api/incidents/{inc_id}/notes", json={"author": "pytest", "content": "Verified port scan sweep."})
    assert note.status_code == 200

    # 6. Ask AI Assistant why 10.0.1.66 was flagged
    ans = client.post("/api/assistant/query", json={"query": "Why was 10.0.1.66 flagged?"})
    assert ans.status_code == 200
    assert "10.0.1.66" in ans.json()["answer"]
    assert len(ans.json()["evidence"]) >= 1

    # 7. What-If analysis
    wi = client.post("/api/simulation/what-if", json={"action": "isolate_device", "target_ip": "10.0.1.66"})
    assert wi.status_code == 200
    assert wi.json()["after"]["reachable_hosts"] == 0

    # 8. Simulate isolation & verify before/after risk drop
    iso = client.post(
        "/api/responses/isolate",
        json={"target_ip": "10.0.1.66", "incident_id": inc_id, "reason": "Automated test isolation"},
    )
    assert iso.status_code == 200
    iso_body = iso.json()
    assert iso_body["status"] == "simulated"
    assert iso_body["risk_after"] < iso_body["risk_before"]

    # 9. Verify topology & incident updated
    topo = client.get("/api/devices/topology").json()
    target_node = next(x for x in topo["nodes"] if x["ip_address"] == "10.0.1.66")
    assert target_node["is_isolated"] is True
    inc_after = client.get(f"/api/incidents/{inc_id}").json()
    assert inc_after["status"] == "contained"

    # 10. Verify threat CSV export
    csv_r = client.get("/api/threats/export")
    assert csv_r.status_code == 200
    assert "event_uid" in csv_r.text
