from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Dict, Optional
import uuid


def make_uid(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:10].upper()}"


@dataclass
class CommonPacketEvent:
    """Unified schema shared by Scapy live capture, simulator, and local agent."""
    src_ip: str
    dst_ip: str
    src_port: int
    dst_port: int
    protocol: str
    packet_size: int
    mode: str = "simulation"  # live | simulation
    tcp_flags: str = ""
    direction: str = "internal"
    timestamp: datetime = field(default_factory=lambda: datetime.now(timezone.utc))
    event_uid: str = field(default_factory=lambda: make_uid("EVT"))
    scenario_tag: Optional[str] = None
    src_hostname: Optional[str] = None
    dst_hostname: Optional[str] = None
    src_role: Optional[str] = None
    dst_role: Optional[str] = None
    auth_failed: bool = False
    meta: Dict[str, Any] = field(default_factory=dict)

    def to_dict(self) -> Dict[str, Any]:
        return {
            "event_uid": self.event_uid,
            "timestamp": self.timestamp.isoformat(),
            "mode": self.mode,
            "src_ip": self.src_ip,
            "dst_ip": self.dst_ip,
            "src_port": self.src_port,
            "dst_port": self.dst_port,
            "protocol": self.protocol,
            "packet_size": self.packet_size,
            "tcp_flags": self.tcp_flags,
            "direction": self.direction,
            "scenario_tag": self.scenario_tag,
        }
