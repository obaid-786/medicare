"""Doctor directory, queue, audit-logged patient access, queue closing and AI assistant."""
from datetime import datetime, timezone

from fastapi import APIRouter
from sqlalchemy import select

from app.agents.graph import run_chat_turn
from app.deps import Ctx, Db, get_scoped
from app.models import STATUS_REVIEWED, STATUS_SENT, AuditLog, Doctor, LabReport, Patient
from app.schemas import (
    AuditLogOut,
    CloseQueueOut,
    DoctorAssistantIn,
    DoctorAssistantOut,
    DoctorOut,
    LabReportOut,
    PatientOut,
    QueueItem,
)

router = APIRouter(tags=["doctors"])
MOCK_IP = "127.0.0.1"  # demo requirement: audit entries use a fixed mock IP


@router.get("/doctors", response_model=list[DoctorOut])
def list_doctors(ctx: Ctx, db: Db) -> list[Doctor]:
    return list(db.scalars(select(Doctor).where(Doctor.clinic_id == ctx.clinic_id).order_by(Doctor.name)))


@router.get("/doctor/{doctor_id}/queue", response_model=list[QueueItem])
def doctor_queue(doctor_id: str, ctx: Ctx, db: Db) -> list[QueueItem]:
    get_scoped(db, Doctor, doctor_id, ctx, "Doctor")
    rows = db.execute(
        select(LabReport, Patient)
        .join(Patient, Patient.id == LabReport.patient_id)
        .where(LabReport.clinic_id == ctx.clinic_id, LabReport.doctor_id == doctor_id, LabReport.status == STATUS_SENT)
        .order_by(LabReport.created_at)
    ).all()
    return [
        QueueItem(patient=PatientOut.model_validate(patient), lab_report=LabReportOut.model_validate(report))
        for report, patient in rows
    ]


@router.post("/doctor/{doctor_id}/open-patient/{patient_id}", response_model=AuditLogOut)
def open_patient(doctor_id: str, patient_id: str, ctx: Ctx, db: Db) -> AuditLog:
    """Called when a doctor opens a patient: writes an audit entry."""
    get_scoped(db, Doctor, doctor_id, ctx, "Doctor")
    get_scoped(db, Patient, patient_id, ctx, "Patient")
    entry = AuditLog(clinic_id=ctx.clinic_id, doctor_id=doctor_id, patient_id=patient_id,
                     action="VIEWED_PATIENT", ip_address=MOCK_IP)
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return entry


@router.post("/doctor/close-queue/{doctor_id}", response_model=CloseQueueOut)
def close_queue(doctor_id: str, ctx: Ctx, db: Db) -> CloseQueueOut:
    doctor = get_scoped(db, Doctor, doctor_id, ctx, "Doctor")
    reports = list(db.scalars(
        select(LabReport).where(
            LabReport.clinic_id == ctx.clinic_id, LabReport.doctor_id == doctor_id, LabReport.status == STATUS_SENT
        )
    ))
    for report in reports:
        report.status = STATUS_REVIEWED
    doctor.current_queue_count = 0
    db.add(AuditLog(clinic_id=ctx.clinic_id, doctor_id=doctor_id, patient_id=None,
                    action="CLOSED_QUEUE", ip_address=MOCK_IP))
    db.commit()
    return CloseQueueOut(cleared=len(reports))


@router.post("/doctor-assistant", response_model=DoctorAssistantOut)
def doctor_assistant(body: DoctorAssistantIn, ctx: Ctx, db: Db) -> DoctorAssistantOut:
    get_scoped(db, Doctor, body.doctor_id, ctx, "Doctor")
    get_scoped(db, Patient, body.patient_id, ctx, "Patient")
    result = run_chat_turn(
        clinic_id=ctx.clinic_id,
        patient_id=body.patient_id,
        transcript=[{"role": "user", "text": body.question, "ts": datetime.now(timezone.utc).isoformat()}],
        forced_intent="doctor_assistant",
    )
    return DoctorAssistantOut(answer=result["reply"])