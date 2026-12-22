"""Request context. This is the ONE place real authentication will plug in later."""
from dataclasses import dataclass
from typing import Annotated, TypeVar

from fastapi import Depends, Header, HTTPException, WebSocket
from sqlalchemy.orm import Session

from app.config import DEFAULT_CLINIC_ID
from app.database import get_db


@dataclass(frozen=True)
class RequestContext:
    clinic_id: str
    actor_id: str | None = None
    actor_role: str | None = None


def get_request_context(
    x_clinic_id: Annotated[str | None, Header()] = None,
    x_actor_id: Annotated[str | None, Header()] = None,
    x_actor_role: Annotated[str | None, Header()] = None,
) -> RequestContext:
    """DEMO ONLY: trusts client-supplied headers. Replace this single function with
    JWT/session validation (and derive clinic_id from the token) to enable real auth."""
    return RequestContext(
        clinic_id=(x_clinic_id or DEFAULT_CLINIC_ID).strip(),
        actor_id=x_actor_id,
        actor_role=x_actor_role,
    )


def get_ws_context(websocket: WebSocket) -> RequestContext:
    """Browsers cannot set custom headers on WebSockets, so use query params."""
    params = websocket.query_params
    return RequestContext(
        clinic_id=(params.get("clinic_id") or DEFAULT_CLINIC_ID).strip(),
        actor_id=params.get("actor_id"),
        actor_role=params.get("actor_role"),
    )


Ctx = Annotated[RequestContext, Depends(get_request_context)]
Db = Annotated[Session, Depends(get_db)]

ModelT = TypeVar("ModelT")


def get_scoped(db: Session, model: type[ModelT], obj_id: str, ctx: RequestContext, label: str) -> ModelT:
    """Fetch a row by id, enforcing tenant isolation. 404 for missing OR foreign-clinic rows."""
    obj = db.get(model, obj_id)
    if obj is None or getattr(obj, "clinic_id", None) != ctx.clinic_id:
        raise HTTPException(status_code=404, detail=f"{label} not found")
    return obj