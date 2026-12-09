"""WebSocket endpoints: patient chat, employee handoff feed, WebRTC signalling relay."""
import asyncio
import logging
from datetime import datetime, timezone

from fastapi import APIRouter, WebSocket, WebSocketDisconnect

from app.agents.graph import run_chat_turn
from app.config import settings
from app.database import SessionLocal
from app.deps import get_ws_context
from app.models import Patient
from app.services.ws_manager import hub
from app.utils.rate_limit import SlidingWindowLimiter, client_ip

logger = logging.getLogger(__name__)
router = APIRouter()
chat_limiter = SlidingWindowLimiter(settings.chat_rate_limit_per_minute, 60)


def _patient_exists(clinic_id: str, patient_id: str) -> bool:
    with SessionLocal() as db:
        patient = db.get(Patient, patient_id)
        return patient is not None and patient.clinic_id == clinic_id


def _now() -> str:
    return datetime.now(timezone.utc).isoformat()


@router.websocket("/ws/chat/{patient_id}")
async def chat_socket(websocket: WebSocket, patient_id: str) -> None:
    ctx = get_ws_context(websocket)
    await websocket.accept()
    if not await asyncio.to_thread(_patient_exists, ctx.clinic_id, patient_id):
        await websocket.close(code=4404)
        return

    ip = client_ip(websocket)
    transcript: list[dict[str, str]] = []
    try:
        while True:
            try:
                data = await websocket.receive_json()
            except ValueError:  # malformed JSON: ignore
                continue
            if not isinstance(data, dict) or data.get("type") != "user_message":
                continue
            text = str(data.get("text", "")).strip()[:2000]
            if not text:
                continue
            if not chat_limiter.allow(ip):
                await websocket.send_json({
                    "type": "assistant_message", "handoff": False,
                    "text": "You are sending messages very quickly. Please wait a moment and try again.",
                })
                continue

            transcript.append({"role": "user", "text": text, "ts": _now()})
            await websocket.send_json({"type": "typing"})
            try:
                result = await asyncio.to_thread(
                    run_chat_turn, clinic_id=ctx.clinic_id, patient_id=patient_id, transcript=transcript
                )
            except Exception:  # noqa: BLE001 - keep the socket alive on agent errors
                logger.exception("Agent run failed")
                result = {"reply": "Sorry, something went wrong on our side. Please try again.", "handoff": False}

            transcript.append({"role": "assistant", "text": result["reply"], "ts": _now()})
            del transcript[:-50]  # cap memory per connection
            await websocket.send_json({"type": "assistant_message", "text": result["reply"],
                                       "handoff": result["handoff"]})
            if result["handoff"]:
                await websocket.send_json({
                    "type": "handoff_notice",
                    "text": "A care team member has been notified and will join this chat shortly.",
                })
    except WebSocketDisconnect:
        return


@router.websocket("/ws/employee")
async def employee_socket(websocket: WebSocket) -> None:
    await hub.connect_employee(websocket)  # accepts, then replays recent handoff requests
    try:
        while True:
            await websocket.receive_text()  # keep-alive; also detects disconnects
    except WebSocketDisconnect:
        pass
    finally:
        hub.disconnect_employee(websocket)


@router.websocket("/ws/signal/{room_id}")
async def signal_socket(websocket: WebSocket, room_id: str) -> None:
    await websocket.accept()
    if len(room_id) > 100 or not await hub.join_room(room_id, websocket):
        await websocket.close(code=4409)  # room full or invalid id
        return
    try:
        while True:
            message = await websocket.receive_json()
            await hub.relay(room_id, websocket, message)
    except (WebSocketDisconnect, ValueError):
        pass
    finally:
        await hub.leave_room(room_id, websocket)