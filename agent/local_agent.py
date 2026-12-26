"""Optional Local Network Agent for Hybrid Mode.

Runs locally on an authorized host with Scapy to capture packet metadata ONLY
(no payloads) and ship small batches securely to a remote or local DOOMSDAY backend.
"""
import argparse
import os
import time
from typing import Any, Dict, List

import httpx


def run_agent(backend_url: str, interface: str | None, token: str, batch_size: int = 25, agent_id: str = "local-agent-01") -> None:
    from scapy.all import IP, TCP, UDP, ICMP, sniff

    buffer: List[Dict[str, Any]] = []
    ingest_url = f"{backend_url.rstrip('/')}/api/agent/ingest"
    headers = {"X-Agent-Token": token} if token else {}

    def flush() -> None:
        nonlocal buffer
        if not buffer:
            return
        payload = {"agent_id": agent_id, "events": buffer}
        buffer = []
        try:
            with httpx.Client(timeout=8.0) as client:
                r = client.post(ingest_url, json=payload, headers=headers)
                print(f"[agent] shipped {len(payload['events'])} events -> HTTP {r.status_code}")
        except Exception as exc:
            print(f"[agent] flush error: {exc}")

    def handle(pkt) -> None:
        if not pkt.haslayer(IP):
            return
        ip_l = pkt[IP]
        proto = "OTHER"
        sp = dp = 0
        flags = ""
        if pkt.haslayer(TCP):
            proto = "TCP"
            sp, dp = int(pkt[TCP].sport), int(pkt[TCP].dport)
            flags = str(pkt[TCP].flags)
        elif pkt.haslayer(UDP):
            proto = "UDP"
            sp, dp = int(pkt[UDP].sport), int(pkt[UDP].dport)
        elif pkt.haslayer(ICMP):
            proto = "ICMP"

        buffer.append(
            {
                "src_ip": str(ip_l.src),
                "dst_ip": str(ip_l.dst),
                "src_port": sp,
                "dst_port": dp,
                "protocol": proto,
                "packet_size": int(len(pkt)),
                "tcp_flags": flags,
                "direction": "internal",
            }
        )
        if len(buffer) >= batch_size:
            flush()

    print(f"[agent] DOOMSDAY local collector starting -> {ingest_url} (iface={interface or 'default'})")
    last = time.monotonic()
    while True:
        sniff(prn=handle, store=False, iface=interface, timeout=2)
        if time.monotonic() - last >= 2.0:
            flush()
            last = time.monotonic()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="DOOMSDAY Hybrid Mode Local Network Agent")
    parser.add_argument("--backend", default=os.getenv("DOOMSDAY_BACKEND_URL", "http://localhost:8000"))
    parser.add_argument("--iface", default=None)
    parser.add_argument("--token", default=os.getenv("AGENT_AUTH_TOKEN", ""))
    parser.add_argument("--batch-size", type=int, default=25)
    parser.add_argument("--agent-id", default="local-agent-01")
    args = parser.parse_args()
    run_agent(args.backend, args.iface, args.token, args.batch_size, args.agent_id)
