"""Downloadable prescription PDF."""
from fastapi import APIRouter, Response
from sqlalchemy import select

from app.deps import Ctx, Db, get_scoped
from app.models import Patient, Vitals
from app.utils.pdf import build_prescription_pdf

router = APIRouter(tags=["prescriptions"])

# Sample entries only; deliberately contains no real dosing information.
SAMPLE_MEDICINES = [
    ("Sample vitamin D3 tablet (mock)", "Once daily as directed by your doctor"),
    ("Sample oral rehydration salts (mock)", "As needed, follow the label"),
    ("Sample antacid (mock)", "As directed by your doctor"),
]


@router.get("/generate-prescription/{patient_id}")
def generate_prescription(patient_id: str, ctx: Ctx, db: Db) -> Response:
    patient = get_scoped(db, Patient, patient_id, ctx, "Patient")
    latest = db.scalars(
        select(Vitals).where(Vitals.clinic_id == ctx.clinic_id, Vitals.patient_id == patient_id)
        .order_by(Vitals.date.desc()).limit(1)
    ).first()
    vitals = None
    if latest:
        vitals = {"date": latest.date, "blood_pressure": latest.blood_pressure, "heart_rate": latest.heart_rate,
                  "sugar_level": latest.sugar_level, "steps_walked": latest.steps_walked,
                  "sleep_hours": latest.sleep_hours}
    pdf = build_prescription_pdf(
        patient_id=patient.id, patient_name=patient.name, age=patient.age, gender=patient.gender,
        history=patient.diagnosis_history, vitals=vitals, medicines=SAMPLE_MEDICINES,
    )
    return Response(
        content=pdf,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="prescription-{patient_id}.pdf"'},
    )