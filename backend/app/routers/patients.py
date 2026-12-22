"""Patient registration, listing and vitals."""
from fastapi import APIRouter
from sqlalchemy import select

from app.deps import Ctx, Db, get_scoped
from app.models import Patient, Vitals
from app.schemas import PatientCreate, PatientOut, VitalsOut

router = APIRouter(tags=["patients"])


@router.post("/register-patient", response_model=PatientOut, status_code=201)
def register_patient(body: PatientCreate, ctx: Ctx, db: Db) -> Patient:
    patient = Patient(clinic_id=ctx.clinic_id, name=body.name, age=body.age, gender=body.gender)
    db.add(patient)
    db.commit()
    db.refresh(patient)
    return patient


@router.get("/patients", response_model=list[PatientOut])
def list_patients(ctx: Ctx, db: Db) -> list[Patient]:
    return list(db.scalars(select(Patient).where(Patient.clinic_id == ctx.clinic_id).order_by(Patient.created_at)))


@router.get("/patients/{patient_id}/vitals", response_model=list[VitalsOut])
def patient_vitals(patient_id: str, ctx: Ctx, db: Db) -> list[Vitals]:
    get_scoped(db, Patient, patient_id, ctx, "Patient")
    return list(db.scalars(
        select(Vitals).where(Vitals.clinic_id == ctx.clinic_id, Vitals.patient_id == patient_id).order_by(Vitals.date)
    ))