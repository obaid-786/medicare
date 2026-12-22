"""Tiny in-memory sliding-window rate limiter (per key, e.g. client IP)."""
import time
from collections import defaultdict, deque

from fastapi import WebSocket


class SlidingWindowLimiter:
    def __init__(self, max_events: int, window_seconds: float = 60.0) -> None:
        self.max_events = max_events
        self.window = window_seconds
        self._events: dict[str, deque[float]] = defaultdict(deque)

    def allow(self, key: str) -> bool:
        now = time.monotonic()
        events = self._events[key]
        while events and now - events[0] > self.window:
            events.popleft()
        if len(events) >= self.max_events:
            return False
        events.append(now)
        return True


def client_ip(websocket: WebSocket) -> str:
    """Prefer X-Forwarded-For (set by hosting proxies) over the socket peer address."""
    forwarded = websocket.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    return websocket.client.host if websocket.client else "unknown"