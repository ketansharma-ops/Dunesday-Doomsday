"""Network Digital Twin & Controlled Attack Simulator.

Emits CommonPacketEvent objects directly into the same NetworkEventPipeline as live Scapy capture.
"""
from datetime import datetime, timedelta, timezone
import random
import threading
import time
from typing import Any, Dict, List, Optional

from backend.app.db.session import SessionLocal
from backend.app.models.entities import (
    AuditLog,
    Connection,
    Device,
    Incident,
    NetworkEvent,
    NetworkFlow,
    ResponseAction,
    SimulationConfig,
    SimulationDevice,
    ThreatDetection,
)
from backend.app.network.pipeline import event_pipeline
from backend.app.network.schema import CommonPacketEvent
from backend.app.ws.manager import ws_manager


DEFAULT_VIRTUAL_DEVICES: List[Dict[str, Any]] = [
    {"ip": "10.0.1.1", "hostname": "core-fw-01", "role": "firewall", "x": 450, "y": 40, "connected_to": ["10.0.1.2"]},
    {"ip": "10.0.1.2", "hostname": "core-sw-01", "role": "switch", "x": 450, "y": 170, "connected_to": ["10.0.1.10", "10.0.1.11", "10.0.1.12", "10.0.1.20", "10.0.1.21", "10.0.1.30", "10.0.1.40", "10.0.1.50"]},
    {"ip": "10.0.1.10", "hostname": "api-gw-01", "role": "server", "x": 160, "y": 310, "connected_to": ["10.0.1.11", "10.0.1.12"]},
    {"ip": "10.0.1.11", "hostname": "auth-srv-01", "role": "auth_server", "x": 340, "y": 310, "connected_to": ["10.0.1.12"]},
    {"ip": "10.0.1.12", "hostname": "db-prod-01", "role": "database", "x": 540, "y": 310, "connected_to": []},
    {"ip": "10.0.1.20", "hostname": "ws-finance-01", "role": "workstation", "x": 740, "y": 310, "connected_to": ["10.0.1.10", "10.0.1.11"]},
    {"ip": "10.0.1.21", "hostname": "ws-eng-04", "role": "workstation", "x": 120, "y": 460, "connected_to": ["10.0.1.10", "10.0.1.12"]},
    {"ip": "10.0.1.22", "hostname": "ws-ops-07", "role": "workstation", "x": 300, "y": 460, "connected_to": ["10.0.1.2", "10.0.1.10"]},
    {"ip": "10.0.1.30", "hostname": "nas-vault-01", "role": "storage", "x": 490, "y": 460, "connected_to": ["10.0.1.12"]},
    {"ip": "10.0.1.40", "hostname": "iot-cam-03", "role": "iot", "x": 680, "y": 460, "connected_to": ["10.0.1.2"]},
    {"ip": "10.0.1.50", "hostname": "dev-sandbox-02", "role": "workstation", "x": 850, "y": 460, "connected_to": ["10.0.1.10", "10.0.1.11", "10.0.1.12"]},
    {"ip": "10.0.1.66", "hostname": "ws-guest-14", "role": "workstation", "x": 210, "y": 600, "connected_to": ["10.0.1.2", "10.0.1.10", "10.0.1.11", "10.0.1.12", "10.0.1.30"]},
]


class NetworkSimulator:
    def __init__(self) -> None:
        self._thread: Optional[threading.Thread] = None
        self._stop_event = threading.Event()
        self.is_running = False
        self.active_scenario = "normal"
        self.intensity = 1.0
        self.speed = 1.0
        self.total_generated = 0

    def ensure_default_devices(self) -> None:
        db = SessionLocal()
        try:
            if db.query(SimulationDevice).count() == 0:
                for d in DEFAULT_VIRTUAL_DEVICES:
                    db.add(
                        SimulationDevice(
                            ip_address=d["ip"],
                            hostname=d["hostname"],
                            role=d["role"],
                            subnet="10.0.1.0/24",
                            is_compromised=False,
                            is_isolated=False,
                            is_online=True,
                            pos_x=d["x"],
                            pos_y=d["y"],
                            connected_to=d["connected_to"],
                        )
                    )
                    if not db.query(Device).filter(Device.ip_address == d["ip"]).first():
                        db.add(
                            Device(
                                ip_address=d["ip"],
                                hostname=d["hostname"],
                                device_role=d["role"],
                                mode="simulation",
                                status="normal",
                                risk_score=0.0,
                            )
                        )
            cfg = db.query(SimulationConfig).filter(SimulationConfig.name == "default").first()
            if not cfg:
                db.add(
                    SimulationConfig(
                        name="default",
                        active_scenario="normal",
                        intensity=1.0,
                        speed=1.0,
                        is_running=False,
                        config_json={"subnet": "10.0.1.0/24"},
                    )
                )
            db.commit()
        finally:
            db.close()

    def start(self, scenario: str = "normal", intensity: float = 1.0, speed: float = 1.0) -> None:
        self.ensure_default_devices()
        self.active_scenario = scenario
        self.intensity = intensity
        self.speed = speed
        self._sync_config(running=True)

        if self.is_running and self._thread and self._thread.is_alive():
            return
        self._stop_event.clear()
        self.is_running = True
        self._thread = threading.Thread(target=self._loop, name="doomsday-simulator", daemon=True)
        self._thread.start()
        ws_manager.enqueue("simulation_status", self.get_status_dict())

    def stop(self) -> None:
        self._stop_event.set()
        self.is_running = False
        self._sync_config(running=False)
        if self._thread and self._thread.is_alive():
            self._thread.join(timeout=2.0)
        ws_manager.enqueue("simulation_status", self.get_status_dict())

    def _sync_config(self, running: bool) -> None:
        db = SessionLocal()
        try:
            cfg = db.query(SimulationConfig).filter(SimulationConfig.name == "default").first()
            if cfg:
                cfg.is_running = running
                cfg.active_scenario = self.active_scenario
                cfg.intensity = self.intensity
                cfg.speed = self.speed
                db.commit()
        finally:
            db.close()

    def get_status_dict(self) -> Dict[str, Any]:
        return {
            "is_running": self.is_running,
            "active_scenario": self.active_scenario,
            "intensity": self.intensity,
            "speed": self.speed,
            "total_generated": self.total_generated,
        }

    def generate_scenario_burst(
        self,
        scenario: str,
        intensity: float = 1.0,
        source_ip: Optional[str] = None,
        target_ip: Optional[str] = None,
        burst_count: Optional[int] = None,
        flush_now: bool = True,
    ) -> Dict[str, Any]:
        self.ensure_default_devices()
        db = SessionLocal()
        try:
            sim_devices = db.query(SimulationDevice).filter(SimulationDevice.is_online == True).all()  # noqa: E712
            if not sim_devices:
                return {"generated": 0, "processed": 0, "threats": 0, "incidents": 0}
            active_devices = [d for d in sim_devices if not d.is_isolated]
            by_ip = {d.ip_address: d for d in sim_devices}
        finally:
            db.close()

        if len(active_devices) < 2:
            return {"generated": 0, "processed": 0, "threats": 0, "incidents": 0, "note": "Insufficient non-isolated devices."}

        now = datetime.now(timezone.utc)
        events: List[CommonPacketEvent] = []
        rnd = random.Random()

        def pick_pair() -> tuple[SimulationDevice, SimulationDevice]:
            s = by_ip.get(source_ip) if source_ip in by_ip else rnd.choice(active_devices)
            candidates = [d for d in active_devices if d.ip_address != s.ip_address]
            t = by_ip.get(target_ip) if target_ip in by_ip and target_ip != s.ip_address else rnd.choice(candidates)
            return s, t

        if scenario == "normal":
            n = burst_count or max(4, int(6 * intensity))
            for i in range(n):
                s, t = pick_pair()
                proto = rnd.choice(["TCP", "TCP", "UDP", "TCP"])
                port = rnd.choice([80, 443, 53, 5432, 8080])
                events.append(
                    CommonPacketEvent(
                        src_ip=s.ip_address,
                        dst_ip=t.ip_address,
                        src_port=rnd.randint(40000, 62000),
                        dst_port=port,
                        protocol=proto,
                        packet_size=rnd.randint(180, 920),
                        mode="simulation",
                        tcp_flags="PA" if proto == "TCP" else "",
                        direction="internal",
                        timestamp=now - timedelta(seconds=max(0.2, (n - i) * 0.45)),
                        scenario_tag="normal",
                        src_hostname=s.hostname,
                        dst_hostname=t.hostname,
                        src_role=s.role,
                        dst_role=t.role,
                    )
                )

        elif scenario in ("port_scan", "compromised_device"):
            attacker = by_ip.get(source_ip or "10.0.1.66") or rnd.choice(active_devices)
            if attacker.is_isolated:
                return {"generated": 0, "processed": 0, "threats": 0, "incidents": 0, "note": f"Source {attacker.ip_address} is isolated."}
            target = by_ip.get(target_ip or "10.0.1.12") or rnd.choice([d for d in active_devices if d.ip_address != attacker.ip_address])
            scan_ports = [21, 22, 23, 25, 53, 80, 110, 135, 139, 143, 443, 445, 1433, 1521, 3306, 3389, 5432, 5900, 6379, 8080, 8443, 9200]
            n = burst_count or min(len(scan_ports), max(14, int(18 * intensity)))
            chosen_ports = rnd.sample(scan_ports, k=min(n, len(scan_ports)))
            for i, port in enumerate(chosen_ports):
                events.append(
                    CommonPacketEvent(
                        src_ip=attacker.ip_address,
                        dst_ip=target.ip_address,
                        src_port=rnd.randint(41000, 65000),
                        dst_port=port,
                        protocol="TCP",
                        packet_size=rnd.randint(52, 92),
                        mode="simulation",
                        tcp_flags="S" if i % 3 != 0 else "SR",
                        direction="internal",
                        timestamp=now - timedelta(milliseconds=max(100, (len(chosen_ports) - i) * 90)),
                        scenario_tag=scenario,
                        src_hostname=attacker.hostname,
                        dst_hostname=target.hostname,
                        src_role=attacker.role,
                        dst_role=target.role,
                    )
                )
            # Mark virtual device compromised in twin
            db = SessionLocal()
            try:
                sd = db.query(SimulationDevice).filter(SimulationDevice.ip_address == attacker.ip_address).first()
                if sd:
                    sd.is_compromised = True
                    db.commit()
            finally:
                db.close()

        elif scenario == "dos_flood":
            attacker = by_ip.get(source_ip or "10.0.1.66") or rnd.choice(active_devices)
            if attacker.is_isolated:
                return {"generated": 0, "processed": 0, "threats": 0, "incidents": 0, "note": f"Source {attacker.ip_address} is isolated."}
            target = by_ip.get(target_ip or "10.0.1.10") or rnd.choice([d for d in active_devices if d.ip_address != attacker.ip_address])
            n = burst_count or max(45, int(65 * intensity))
            for i in range(n):
                events.append(
                    CommonPacketEvent(
                        src_ip=attacker.ip_address,
                        dst_ip=target.ip_address,
                        src_port=rnd.randint(1024, 65000),
                        dst_port=443,
                        protocol="TCP",
                        packet_size=rnd.randint(900, 1480),
                        mode="simulation",
                        tcp_flags="S",
                        direction="internal",
                        timestamp=now - timedelta(milliseconds=max(20, (n - i) * 4)),
                        scenario_tag="dos_flood",
                        src_hostname=attacker.hostname,
                        dst_hostname=target.hostname,
                        src_role=attacker.role,
                        dst_role=target.role,
                    )
                )

        elif scenario == "brute_force":
            attacker = by_ip.get(source_ip or "10.0.1.50") or rnd.choice(active_devices)
            if attacker.is_isolated:
                return {"generated": 0, "processed": 0, "threats": 0, "incidents": 0, "note": f"Source {attacker.ip_address} is isolated."}
            target = by_ip.get(target_ip or "10.0.1.11") or rnd.choice([d for d in active_devices if d.ip_address != attacker.ip_address])
            n = burst_count or max(20, int(28 * intensity))
            for i in range(n):
                events.append(
                    CommonPacketEvent(
                        src_ip=attacker.ip_address,
                        dst_ip=target.ip_address,
                        src_port=rnd.randint(43000, 62000),
                        dst_port=22,
                        protocol="TCP",
                        packet_size=rnd.randint(160, 320),
                        mode="simulation",
                        tcp_flags="PA" if i % 4 == 0 else "R",
                        direction="internal",
                        timestamp=now - timedelta(milliseconds=max(50, (n - i) * 45)),
                        scenario_tag="brute_force",
                        src_hostname=attacker.hostname,
                        dst_hostname=target.hostname,
                        src_role=attacker.role,
                        dst_role=target.role,
                        auth_failed=(i % 5 != 0),
                    )
                )

        elif scenario == "suspicious_comm":
            attacker = by_ip.get(source_ip or "10.0.1.40") or rnd.choice(active_devices)
            if attacker.is_isolated:
                return {"generated": 0, "processed": 0, "threats": 0, "incidents": 0, "note": f"Source {attacker.ip_address} is isolated."}
            target = by_ip.get(target_ip or "10.0.1.30") or rnd.choice([d for d in active_devices if d.ip_address != attacker.ip_address])
            n = burst_count or max(18, int(26 * intensity))
            for i in range(n):
                events.append(
                    CommonPacketEvent(
                        src_ip=attacker.ip_address,
                        dst_ip=target.ip_address,
                        src_port=rnd.randint(45000, 65000),
                        dst_port=rnd.choice([4444, 8443, 9001, 1080, 31337, 8081]),
                        protocol="TCP",
                        packet_size=rnd.randint(1050, 1460),
                        mode="simulation",
                        tcp_flags="PA",
                        direction="outbound",
                        timestamp=now - timedelta(milliseconds=max(50, (n - i) * 65)),
                        scenario_tag="suspicious_comm",
                        src_hostname=attacker.hostname,
                        dst_hostname=target.hostname,
                        src_role=attacker.role,
                        dst_role=target.role,
                    )
                )

        self.total_generated += len(events)
        if flush_now:
            res = event_pipeline.submit_and_flush_now(events)
            return {"generated": len(events), **res}
        else:
            for e in events:
                event_pipeline.submit(e)
            return {"generated": len(events), "queued": True}

    def _loop(self) -> None:
        while not self._stop_event.is_set():
            try:
                self.generate_scenario_burst(
                    scenario=self.active_scenario,
                    intensity=self.intensity,
                    burst_count=6 if self.active_scenario == "normal" else None,
                    flush_now=False,
                )
            except Exception as exc:
                print(f"[simulator] loop error: {exc}")
            sleep_sec = max(1.0, 3.0 / max(self.speed, 0.25))
            self._stop_event.wait(timeout=sleep_sec)

    def reset_environment(self) -> Dict[str, Any]:
        self.stop()
        event_pipeline.clear_runtime_counters()
        db = SessionLocal()
        try:
            db.query(ThreatDetection).filter(ThreatDetection.mode == "simulation").delete()
            db.query(NetworkEvent).filter(NetworkEvent.mode == "simulation").delete()
            db.query(NetworkFlow).filter(NetworkFlow.mode == "simulation").delete()
            db.query(Connection).filter(Connection.mode == "simulation").delete()
            db.query(ResponseAction).filter(ResponseAction.mode == "simulation").delete()
            db.query(Incident).filter(Incident.mode == "simulation").delete()
            db.query(Device).filter(Device.mode == "simulation").delete()
            db.query(SimulationDevice).delete()
            db.add(
                AuditLog(
                    actor="soc-admin",
                    action="simulation_reset",
                    target="digital-twin",
                    severity="info",
                    details_json={"reason": "Environment reset to clean baseline"},
                )
            )
            db.commit()
        finally:
            db.close()

        self.total_generated = 0
        self.active_scenario = "normal"
        self.ensure_default_devices()
        ws_manager.enqueue("simulation_reset", {"status": "reset"})
        return {"status": "reset", "devices": len(DEFAULT_VIRTUAL_DEVICES)}


simulator = NetworkSimulator()
