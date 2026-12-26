"""Scapy-based live packet capture collector (metadata only — no payloads stored)."""
import threading
from typing import Any, Dict, List, Optional

from backend.app.network.pipeline import event_pipeline
from backend.app.network.schema import CommonPacketEvent


def list_network_interfaces() -> Dict[str, Any]:
    """List network interfaces safely via Scapy without crashing if Npcap/libpcap is missing."""
    try:
        from scapy.all import get_if_list, conf

        items: List[Dict[str, Any]] = []
        if hasattr(conf, "ifaces") and conf.ifaces:
            for _, iface in conf.ifaces.items():
                name = getattr(iface, "name", str(iface))
                desc = getattr(iface, "description", name) or name
                ip = getattr(iface, "ip", None) or None
                is_loop = "loopback" in desc.lower() or ip == "127.0.0.1"
                items.append(
                    {
                        "name": name,
                        "description": desc,
                        "ip": ip,
                        "is_loopback": is_loop,
                        "is_up": True,
                    }
                )
        else:
            for name in get_if_list():
                items.append({"name": name, "description": name, "ip": None, "is_loopback": False, "is_up": True})
        return {"available": True, "interfaces": items, "note": None}
    except Exception as exc:
        return {
            "available": False,
            "interfaces": [],
            "note": f"Scapy live capture unavailable ({exc}). Install Npcap (Windows) or run with capture privileges, or use Simulation Mode.",
        }


class LiveCaptureManager:
    """Manages a background Scapy sniffer feeding the common event pipeline."""

    def __init__(self) -> None:
        self._thread: Optional[threading.Thread] = None
        self._stop_event = threading.Event()
        self.is_running = False
        self.active_interface: Optional[str] = None
        self.captured_count = 0
        self.last_error: Optional[str] = None

    def start(self, interface: Optional[str] = None) -> Dict[str, Any]:
        if self.is_running:
            return {"started": True, "interface": self.active_interface, "error": None}
        try:
            import scapy.all as scapy  # noqa: F401
        except Exception as exc:
            self.last_error = f"Scapy import failed: {exc}"
            return {"started": False, "interface": interface, "error": self.last_error}

        self._stop_event.clear()
        self.active_interface = interface or None
        self.last_error = None
        self.is_running = True
        self._thread = threading.Thread(target=self._sniff_loop, name="doomsday-scapy", daemon=True)
        self._thread.start()
        return {"started": True, "interface": self.active_interface, "error": None}

    def stop(self) -> None:
        self._stop_event.set()
        self.is_running = False
        if self._thread and self._thread.is_alive():
            self._thread.join(timeout=2.0)

    def _sniff_loop(self) -> None:
        try:
            from scapy.all import IP, TCP, UDP, ICMP, sniff

            def _handle(pkt) -> None:
                if not pkt.haslayer(IP):
                    return
                ip_layer = pkt[IP]
                proto = "OTHER"
                src_port = 0
                dst_port = 0
                flags = ""

                if pkt.haslayer(TCP):
                    proto = "TCP"
                    src_port = int(pkt[TCP].sport)
                    dst_port = int(pkt[TCP].dport)
                    flags = str(pkt[TCP].flags)
                elif pkt.haslayer(UDP):
                    proto = "UDP"
                    src_port = int(pkt[UDP].sport)
                    dst_port = int(pkt[UDP].dport)
                elif pkt.haslayer(ICMP):
                    proto = "ICMP"

                direction = "internal"
                if ip_layer.src.startswith(("10.", "192.168.", "172.16.")) and not ip_layer.dst.startswith(("10.", "192.168.", "172.16.")):
                    direction = "outbound"
                elif not ip_layer.src.startswith(("10.", "192.168.", "172.16.")) and ip_layer.dst.startswith(("10.", "192.168.", "172.16.")):
                    direction = "inbound"

                evt = CommonPacketEvent(
                    src_ip=str(ip_layer.src),
                    dst_ip=str(ip_layer.dst),
                    src_port=src_port,
                    dst_port=dst_port,
                    protocol=proto,
                    packet_size=int(len(pkt)),  # Metadata only — NO payload stored
                    mode="live",
                    tcp_flags=flags,
                    direction=direction,
                )
                self.captured_count += 1
                event_pipeline.submit(evt)

            kwargs: Dict[str, Any] = {
                "prn": _handle,
                "store": False,
                "stop_filter": lambda _: self._stop_event.is_set(),
                "timeout": 2,
            }
            if self.active_interface:
                kwargs["iface"] = self.active_interface

            while not self._stop_event.is_set():
                sniff(**kwargs)
        except PermissionError:
            self.last_error = "Insufficient permissions for raw packet capture. Run elevated/with CAP_NET_RAW or use Simulation Mode."
            self.is_running = False
        except Exception as exc:
            self.last_error = f"Live capture stopped: {exc}. Use Simulation Mode if Npcap/libpcap is unavailable."
            self.is_running = False


live_collector = LiveCaptureManager()
