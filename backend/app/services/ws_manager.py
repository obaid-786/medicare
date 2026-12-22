"""WebSocket hub: employee broadcasts (Redis pub/sub when configured) and WebRTC signalling rooms."""
import asyncio
import json
import logging
from collections import deque
from typing import Any

import redis.asyncio as aioredis
from fastapi import WebSocket

from app.config import settings

logger = logging.getLogger(__name__)
HANDOFF_CHANNEL = "medicare:handoffs"


class ConnectionHub:
    def __init__(self) -> None:
        self._employees: set[WebSocket] = set()
        self._rooms: dict[str, set[WebSocket]] = {}
        self._recent: deque[dict[str, Any]] = deque(maxlen=20)  # replayed to late-joining employees
        self._loop: asyncio.AbstractEventLoop | None = None
        self._redis: aioredis.Redis | None = None
        self._listener: asyncio.Task | None = None

    # ---------- lifecycle ----------
    def bind_loop(self, loop: asyncio.AbstractEventLoop) -> None:
        """Remember the server loop so worker threads (LangGraph nodes) can broadcast."""
        self._loop = loop

    async def start(self) -> None:
        if not settings.redis_url:
            return
        try:
            client = aioredis.from_url(settings.redis_url, decode_responses=True)
            await client.ping()
            self._redis = client
            self._listener = asyncio.create_task(self._listen())
            logger.info("Redis pub/sub enabled for employee broadcasts")
        except Exception as exc:  # noqa: BLE001
            logger.warning("Redis unavailable (%s); using in-memory hub", exc)
            self._redis = None

    async def stop(self) -> None:
        if self._listener:
            self._listener.cancel()
        if self._redis:
            await self._redis.aclose()

    async def _listen(self) -> None:
        assert self._redis is not None
        pubsub = self._redis.pubsub()
        await pubsub.subscribe(HANDOFF_CHANNEL)
        try:
            async for message in pubsub.listen():
                if message.get("type") == "message":
                    await self._fanout(json.loads(message["data"]))
        except asyncio.CancelledError:
            raise
        except Exception as exc:  # noqa: BLE001
            logger.warning("Redis listener stopped (%s); falling back to in-memory fan-out", exc)
        finally:
            await pubsub.aclose()

    # ---------- employee channel ----------
    async def connect_employee(self, websocket: WebSocket) -> None:
        await websocket.accept()
        self._employees.add(websocket)
        for payload in list(self._recent):
            await self._safe_send(websocket, payload)

    def disconnect_employee(self, websocket: WebSocket) -> None:
        self._employees.discard(websocket)

    async def broadcast_to_employees(self, payload: dict[str, Any]) -> None:
        if self._redis and self._listener and not self._listener.done():
            try:
                await self._redis.publish(HANDOFF_CHANNEL, json.dumps(payload))
                return
            except Exception as exc:  # noqa: BLE001
                logger.warning("Redis publish failed (%s); delivering locally", exc)
        await self._fanout(payload)

    def publish_handoff_sync(self, payload: dict[str, Any]) -> None:
        """Thread-safe entry point used by the Handoff agent (which runs in a worker thread)."""
        if self._loop is None:
            logger.warning("Event loop not bound; handoff alert dropped")
            return
        asyncio.run_coroutine_threadsafe(self.broadcast_to_employees(payload), self._loop)

    async def _fanout(self, payload: dict[str, Any]) -> None:
        self._recent.append(payload)
        for websocket in list(self._employees):
            if not await self._safe_send(websocket, payload):
                self._employees.discard(websocket)

    # ---------- WebRTC signalling rooms (max 2 peers) ----------
    async def join_room(self, room_id: str, websocket: WebSocket) -> bool:
        peers = self._rooms.setdefault(room_id, set())
        if len(peers) >= 2:
            return False
        others = list(peers)
        peers.add(websocket)
        await self._safe_send(websocket, {"type": "room-info", "peers": len(others)})
        for peer in others:
            await self._safe_send(peer, {"type": "peer-joined"})
        return True

    async def leave_room(self, room_id: str, websocket: WebSocket) -> None:
        peers = self._rooms.get(room_id, set())
        peers.discard(websocket)
        if not peers:
            self._rooms.pop(room_id, None)
        for peer in list(peers):
            await self._safe_send(peer, {"type": "peer-left"})

    async def relay(self, room_id: str, sender: WebSocket, message: Any) -> None:
        for peer in list(self._rooms.get(room_id, set())):
            if peer is not sender:
                await self._safe_send(peer, message)

    @staticmethod
    async def _safe_send(websocket: WebSocket, payload: Any) -> bool:
        try:
            await websocket.send_json(payload)
            return True
        except Exception:  # noqa: BLE001 - peer already gone
            return False


hub = ConnectionHub()