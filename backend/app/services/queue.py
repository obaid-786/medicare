"""Doctor queue helpers."""
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models import STATUS_SENT, LabReport


def queue_count(db: Session, clinic_id: str, doctor_id: str) -> int:
    """Number of lab reports currently waiting in a doctor's queue."""
    return (
        db.scalar(
            select(func.count())
            .select_from(LabReport)
            .where(
                LabReport.clinic_id == clinic_id,
                LabReport.doctor_id == doctor_id,
                LabReport.status == STATUS_SENT,
            )
        )
        or 0
    )