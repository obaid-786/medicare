"""Audit log queries."""
from fastapi import APIRouter
from sqlalchemy import select

from app.deps import Ctx, Db
from app.models import AuditLog
from app.schemas import AuditLogOut

router = APIRouter(tags=["audit"])


@router.get("/audit-logs/{doctor_id}", response_model=list[AuditLogOut])
def logs_for_doctor(doctor_id: str, ctx: Ctx, db: Db) -> list[AuditLog]:
    return list(db.scalars(
        select(AuditLog).where(AuditLog.clinic_id == ctx.clinic_id, AuditLog.doctor_id == doctor_id)
        .order_by(AuditLog.timestamp.desc()).limit(500)
    ))


@router.get("/audit-logs", response_model=list[AuditLogOut])
def all_logs(ctx: Ctx, db: Db) -> list[AuditLog]:
    """Admin view: every entry for the clinic."""
    return list(db.scalars(
        select(AuditLog).where(AuditLog.clinic_id == ctx.clinic_id).order_by(AuditLog.timestamp.desc()).limit(500)
    ))