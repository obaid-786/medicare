"""FastAPI application entry point."""
import asyncio
import logging
from contextlib import asynccontextmanager
from collections.abc import AsyncIterator

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app import models  # noqa: F401 - registers tables on Base.metadata
from app.config import settings
from app.database import Base, SessionLocal, engine
from app.routers import audit, doctors, health, lab, patients, prescriptions, ws
from app.seed import seed
from app.services.ws_manager import hub
from app.utils.rag import get_store

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    Base.metadata.create_all(bind=engine)
    with SessionLocal() as db:
        seed(db)
    await asyncio.to_thread(get_store)  # build/load the guideline index before serving traffic
    hub.bind_loop(asyncio.get_running_loop())
    await hub.start()
    yield
    await hub.stop()


app = FastAPI(title="MediCare AI v3", version="3.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=False,  # demo uses headers, not cookies
    allow_methods=["*"],
    allow_headers=["*"],  # includes X-Clinic-Id / X-Actor-Id / X-Actor-Role
)

for api_router in (health.router, patients.router, lab.router, doctors.router, prescriptions.router, audit.router):
    app.include_router(api_router, prefix="/api")
app.include_router(ws.router)