import asyncio
from contextlib import asynccontextmanager

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

from backend.app.api.routes import router as api_router
from backend.app.core.config import get_settings
from backend.app.db.session import Base, SessionLocal, engine
import backend.app.models.entities  # noqa: F401
from backend.app.network.live_capture import live_collector
from backend.app.network.pipeline import event_pipeline
from backend.app.services.seeder import ensure_model_registry, seed_rules
from backend.app.simulation.engine import simulator
from backend.app.ws.manager import ws_manager


settings = get_settings()


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Ensure schema exists (for SQLite tests / quick starts; Postgres uses Alembic)
    if not settings.is_postgres:
        Base.metadata.create_all(bind=engine)

    # Seed reference configuration idempotently
    db = SessionLocal()
    try:
        seed_rules(db)
        ensure_model_registry(db)
    except Exception as exc:
        print(f"[startup] DB seed note: {exc}")
    finally:
        db.close()

    try:
        simulator.ensure_default_devices()
    except Exception as exc:
        print(f"[startup] simulator device note: {exc}")

    ws_manager.bind_loop(asyncio.get_running_loop())
    event_pipeline.start()
    yield
    live_collector.stop()
    simulator.stop()
    event_pipeline.stop()
    await ws_manager.stop()


app = FastAPI(
    title="DOOMSDAY — Autonomous Cyber Threat Intelligence & Response System",
    description="Hybrid AI/ML Intrusion Detection, Network Digital Twin, and SOC Response API",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(api_router)


@app.get("/")
def root():
    return {
        "name": "DOOMSDAY",
        "tagline": "See the Threat. Understand the Attack. Contain the Damage.",
        "docs": "/docs",
        "health": "/api/health",
    }


@app.websocket("/ws/stream")
async def websocket_stream(websocket: WebSocket):
    await ws_manager.connect(websocket)
    try:
        await websocket.send_json({"type": "connected", "data": {"status": "online"}})
        while True:
            # Keep connection alive; ignore client pings gracefully
            await websocket.receive_text()
    except WebSocketDisconnect:
        ws_manager.disconnect(websocket)
    except Exception:
        ws_manager.disconnect(websocket)
