import asyncio
import json
from typing import Any, Dict, List, Set
from fastapi import WebSocket


class ConnectionManager:
    """Thread-safe / async-safe WebSocket broadcaster with batching support."""

    def __init__(self) -> None:
        self.active_connections: Set[WebSocket] = set()
        self._queue: asyncio.Queue[Dict[str, Any]] = asyncio.Queue(maxsize=1000)
        self._loop: asyncio.AbstractEventLoop | None = None
        self._flush_task: asyncio.Task | None = None

    def bind_loop(self, loop: asyncio.AbstractEventLoop) -> None:
        self._loop = loop
        if self._flush_task is None or self._flush_task.done():
            self._flush_task = loop.create_task(self._flush_worker())

    async def stop(self) -> None:
        if self._flush_task and not self._flush_task.done():
            self._flush_task.cancel()
            try:
                await self._flush_task
            except asyncio.CancelledError:
                pass
        for ws in list(self.active_connections):
            try:
                await ws.close()
            except Exception:
                pass
        self.active_connections.clear()

    async def connect(self, websocket: WebSocket) -> None:
        await websocket.accept()
        self.active_connections.add(websocket)

    def disconnect(self, websocket: WebSocket) -> None:
        self.active_connections.discard(websocket)

    def enqueue(self, msg_type: str, data: Any) -> None:
        """Non-blocking publish from sync worker threads or async tasks."""
        payload = {"type": msg_type, "data": data}
        if self._loop and not self._loop.is_closed():
            def _put() -> None:
                if self._queue.full():
                    try:
                        self._queue.get_nowait()
                    except asyncio.QueueEmpty:
                        pass
                try:
                    self._queue.put_nowait(payload)
                except asyncio.QueueFull:
                    pass
            self._loop.call_soon_threadsafe(_put)

    async def broadcast_json(self, message: Dict[str, Any]) -> None:
        if not self.active_connections:
            return
        raw = json.dumps(message, default=str)
        dead: List[WebSocket] = []
        for ws in list(self.active_connections):
            try:
                await ws.send_text(raw)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.active_connections.discard(ws)

    async def _flush_worker(self) -> None:
        while True:
            try:
                first = await self._queue.get()
                batch = [first]
                await asyncio.sleep(0.25)  # Batch events over 250ms window
                while len(batch) < 100:
                    try:
                        batch.append(self._queue.get_nowait())
                    except asyncio.QueueEmpty:
                        break
                if self.active_connections:
                    await self.broadcast_json({"type": "batch", "messages": batch})
            except asyncio.CancelledError:
                break
            except Exception:
                await asyncio.sleep(0.2)


ws_manager = ConnectionManager()
