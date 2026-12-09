"""Idempotent demo seed: 1 clinic, 3 doctors, 2 patients, 14 days of vitals, 1 sample lab report."""
import json
import random
from datetime import date, timedelta

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.config import DEFAULT_CLINIC_ID
from app.models import ChatMemory, Clinic, Doctor, LabReport, Patient, Vitals, STATUS_PENDING
from app.utils.pdf import build_sample_lab_report_pdf

DOCTORS = [
    {"id": "d-demo-1", "name": "Dr. Asha Rao", "specialty": "General Physician"},
    {"id": "d-demo-2", "name": "Dr. Vikram Shah", "specialty": "Cardiologist"},
    {"id": "d-demo-3", "name": "Dr. Meera Iyer", "specialty": "Endocrinologist"},
]
PATIENTS = [
    {"id": "p-demo-1", "name": "Rahul Sharma", "age": 45, "gender": "Male",
     "history": ["2024-03-12: Hypertension diagnosed", "2025-11-02: HbA1c 8.1% (HIGH)",
                 "2026-01-20: LDL cholesterol elevated"]},
    {"id": "p-demo-2", "name": "Anita Verma", "age": 32, "gender": "Female",
     "history": ["2023-07-05: Seasonal allergic rhinitis", "2025-09-14: Iron levels low"]},
]


def seed(db: Session) -> None:
    if db.get(Clinic, DEFAULT_CLINIC_ID) is None:
        db.add(Clinic(id=DEFAULT_CLINIC_ID, name="MediCare Demo Clinic", plan="free"))

    for doc in DOCTORS:
        if db.get(Doctor, doc["id"]) is None:
            db.add(Doctor(clinic_id=DEFAULT_CLINIC_ID, current_queue_count=0, **doc))

    for p in PATIENTS:
        if db.get(Patient, p["id"]) is None:
            db.add(Patient(id=p["id"], clinic_id=DEFAULT_CLINIC_ID, name=p["name"], age=p["age"],
                           gender=p["gender"], encrypted_diagnosis_history=json.dumps(p["history"])))
    db.flush()  # patients must exist before rows that reference them

    for p in PATIENTS:
        has_vitals = db.scalar(select(func.count()).select_from(Vitals).where(Vitals.patient_id == p["id"]))
        if has_vitals:
            continue
        rng = random.Random(p["id"])  # deterministic per patient
        for offset in range(13, -1, -1):
            db.add(Vitals(
                clinic_id=DEFAULT_CLINIC_ID, patient_id=p["id"], date=date.today() - timedelta(days=offset),
                blood_pressure=f"{rng.randint(112, 156)}/{rng.randint(72, 96)}",
                heart_rate=rng.randint(60, 106), sugar_level=rng.randint(92, 214),
                steps_walked=rng.randint(2500, 11500), sleep_hours=round(rng.uniform(4.8, 8.6), 1),
            ))

    if db.get(LabReport, "lr-demo-1") is None:
        db.add(LabReport(
            id="lr-demo-1", clinic_id=DEFAULT_CLINIC_ID, patient_id="p-demo-1", lab_worker_id="lw-demo-1",
            pdf_url="/api/lab-reports/lr-demo-1/pdf", status=STATUS_PENDING,
            pdf_data=build_sample_lab_report_pdf("Rahul Sharma", "p-demo-1"),
        ))

    # Long-term memory demo: this patient has told the assistant about asthma before.
    memory_text = "Chronic condition: asthma"
    exists = db.scalar(select(ChatMemory.id).where(ChatMemory.patient_id == "p-demo-1", ChatMemory.text == memory_text))
    if not exists:
        db.add(ChatMemory(clinic_id=DEFAULT_CLINIC_ID, patient_id="p-demo-1", text=memory_text))
    db.commit()