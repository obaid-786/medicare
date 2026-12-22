"""Pydantic v2 request/response schemas."""
import datetime as dt

from pydantic import BaseModel, ConfigDict, Field, computed_field

from app.utils.vitals import split_bp


class ORMModel(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class PatientCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    name: str = Field(min_length=1, max_length=120)
    age: int = Field(ge=0, le=120)
    gender: str = Field(min_length=1, max_length=32)


class PatientOut(ORMModel):
    id: str
    clinic_id: str
    name: str
    age: int
    gender: str
    diagnosis_history: list[str]
    created_at: dt.datetime


class DoctorOut(ORMModel):
    id: str
    name: str
    specialty: str
    current_queue_count: int


class VitalsOut(ORMModel):
    id: str
    patient_id: str
    date: dt.date
    blood_pressure: str
    heart_rate: int
    sugar_level: int
    steps_walked: int
    sleep_hours: float

    # Convenience fields so charts don't need to parse "120/80".
    @computed_field  # type: ignore[prop-decorator]
    @property
    def systolic(self) -> int:
        return split_bp(self.blood_pressure)[0]

    @computed_field  # type: ignore[prop-decorator]
    @property
    def diastolic(self) -> int:
        return split_bp(self.blood_pressure)[1]


class LabReportOut(ORMModel):
    id: str
    patient_id: str
    lab_worker_id: str
    pdf_url: str
    status: str
    created_at: dt.datetime
    doctor_id: str | None = None


class SendToDoctorIn(BaseModel):
    lab_report_id: str
    doctor_id: str


class SendToDoctorOut(BaseModel):
    report: LabReportOut
    queue_count: int


class QueueItem(BaseModel):
    patient: PatientOut
    lab_report: LabReportOut


class AuditLogOut(ORMModel):
    id: str
    doctor_id: str
    patient_id: str | None = None
    action: str
    ip_address: str
    timestamp: dt.datetime


class CloseQueueOut(BaseModel):
    cleared: int


class DoctorAssistantIn(BaseModel):
    doctor_id: str
    patient_id: str
    question: str = Field(min_length=1, max_length=1000)


class DoctorAssistantOut(BaseModel):
    answer: str