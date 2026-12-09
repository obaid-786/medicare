"""Lab report upload, listing, PDF download and hand-off to a doctor's queue."""
from typing import Annotated

from fastapi import APIRouter, File, Form, HTTPException, Response, UploadFile
from sqlalchemy import select

from app.config import settings
from app.deps import Ctx, Db, get_scoped
from app.models import STATUS_PENDING, STATUS_SENT, Doctor, LabReport, Patient, new_id
from app.schemas import LabReportOut, SendToDoctorIn, SendToDoctorOut
from app.services.queue import queue_count

router = APIRouter(tags=["lab"])


@router.post("/upload-lab-report", response_model=LabReportOut, status_code=201)
def upload_lab_report(
    ctx: Ctx,
    db: Db,
    patient_id: Annotated[str, Form()],
    lab_worker_id: Annotated[str, Form()],
    file: Annotated[UploadFile, File()],
) -> LabReport:
    get_scoped(db, Patient, patient_id, ctx, "Patient")
    data = file.file.read(settings.max_upload_bytes + 1)
    if len(data) > settings.max_upload_bytes:
        raise HTTPException(413, f"File exceeds the {settings.max_upload_bytes // (1024 * 1024)} MB limit")
    if not data.startswith(b"%PDF-"):  # magic-byte check; the filename/content-type can be spoofed
        raise HTTPException(400, "Only valid PDF files are accepted")
    report_id = new_id()
    report = LabReport(
        id=report_id, clinic_id=ctx.clinic_id, patient_id=patient_id, lab_worker_id=lab_worker_id,
        pdf_url=f"/api/lab-reports/{report_id}/pdf", pdf_data=data, status=STATUS_PENDING,
    )
    db.add(report)
    db.commit()
    db.refresh(report)
    return report


@router.get("/lab-reports", response_model=list[LabReportOut])
def list_lab_reports(ctx: Ctx, db: Db, patient_id: str | None = None) -> list[LabReport]:
    query = select(LabReport).where(LabReport.clinic_id == ctx.clinic_id).order_by(LabReport.created_at.desc())
    if patient_id:
        query = query.where(LabReport.patient_id == patient_id)
    return list(db.scalars(query))


@router.get("/lab-reports/{report_id}/pdf")
def get_lab_report_pdf(report_id: str, ctx: Ctx, db: Db) -> Response:
    report = get_scoped(db, LabReport, report_id, ctx, "Lab report")
    return Response(
        content=report.pdf_data,
        media_type="application/pdf",
        headers={"Content-Disposition": f'inline; filename="lab-report-{report_id}.pdf"'},
    )


@router.post("/send-to-doctor", response_model=SendToDoctorOut)
def send_to_doctor(body: SendToDoctorIn, ctx: Ctx, db: Db) -> SendToDoctorOut:
    report = get_scoped(db, LabReport, body.lab_report_id, ctx, "Lab report")
    doctor = get_scoped(db, Doctor, body.doctor_id, ctx, "Doctor")
    previous_doctor_id = report.doctor_id
    report.doctor_id = doctor.id
    report.status = STATUS_SENT
    db.flush()
    doctor.current_queue_count = queue_count(db, ctx.clinic_id, doctor.id)
    if previous_doctor_id and previous_doctor_id != doctor.id:  # re-routed: fix the old doctor's count
        previous = db.get(Doctor, previous_doctor_id)
        if previous:
            previous.current_queue_count = queue_count(db, ctx.clinic_id, previous.id)
    db.commit()
    db.refresh(report)
    return SendToDoctorOut(report=LabReportOut.model_validate(report), queue_count=doctor.current_queue_count)