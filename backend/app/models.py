"""ORM models. Every table carries clinic_id so the app is tenant-ready."""
import json
import uuid
from datetime import date, datetime, timezone

from sqlalchemy import Date, DateTime, ForeignKey, Integer, LargeBinary, String, Text, Unicode
from sqlalchemy.orm import Mapped, mapped_column
from sqlalchemy_utils.types.encrypted.encrypted_type import AesEngine, StringEncryptedType

from app.config import DEFAULT_CLINIC_ID, settings
from app.database import Base

STATUS_PENDING = "Pending"
STATUS_SENT = "Sent to Doctor"
STATUS_REVIEWED = "Reviewed"


def new_id() -> str:
    return str(uuid.uuid4())


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


class ClinicScoped:
    """Mixin: every row belongs to a clinic (tenant)."""

    clinic_id: Mapped[str] = mapped_column(String(64), index=True, default=DEFAULT_CLINIC_ID)


class Clinic(Base):
    __tablename__ = "clinics"

    id: Mapped[str] = mapped_column(String(64), primary_key=True)
    name: Mapped[str] = mapped_column(String(120))
    plan: Mapped[str] = mapped_column(String(16), default="free")  # free | pro
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Patient(ClinicScoped, Base):
    __tablename__ = "patients"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    name: Mapped[str] = mapped_column(String(120))
    age: Mapped[int] = mapped_column(Integer)
    gender: Mapped[str] = mapped_column(String(32))
    # AES-encrypted at rest; holds a JSON list of strings.
    encrypted_diagnosis_history: Mapped[str] = mapped_column(
        StringEncryptedType(Unicode, settings.encryption_key, AesEngine, "pkcs5"), default="[]"
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)

    @property
    def diagnosis_history(self) -> list[str]:
        try:
            data = json.loads(self.encrypted_diagnosis_history or "[]")
        except ValueError:
            return []
        return [str(item) for item in data] if isinstance(data, list) else []


class Doctor(ClinicScoped, Base):
    __tablename__ = "doctors"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    name: Mapped[str] = mapped_column(String(120))
    specialty: Mapped[str] = mapped_column(String(80))
    current_queue_count: Mapped[int] = mapped_column(Integer, default=0)


class LabReport(ClinicScoped, Base):
    __tablename__ = "lab_reports"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    patient_id: Mapped[str] = mapped_column(ForeignKey("patients.id"), index=True)
    lab_worker_id: Mapped[str] = mapped_column(String(64))
    pdf_url: Mapped[str] = mapped_column(String(255))
    # Stored in the DB so reports survive ephemeral disks; deferred so list queries stay light.
    pdf_data: Mapped[bytes] = mapped_column(LargeBinary, deferred=True)
    status: Mapped[str] = mapped_column(String(32), default=STATUS_PENDING)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    doctor_id: Mapped[str | None] = mapped_column(ForeignKey("doctors.id"), nullable=True, index=True)


class AuditLog(ClinicScoped, Base):
    __tablename__ = "audit_logs"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    doctor_id: Mapped[str] = mapped_column(ForeignKey("doctors.id"), index=True)
    patient_id: Mapped[str | None] = mapped_column(ForeignKey("patients.id"), nullable=True)
    action: Mapped[str] = mapped_column(String(64))
    ip_address: Mapped[str] = mapped_column(String(64))
    timestamp: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Vitals(ClinicScoped, Base):
    __tablename__ = "vitals"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    patient_id: Mapped[str] = mapped_column(ForeignKey("patients.id"), index=True)
    date: Mapped[date] = mapped_column(Date)
    blood_pressure: Mapped[str] = mapped_column(String(16))  # "120/80"
    heart_rate: Mapped[int] = mapped_column(Integer)
    sugar_level: Mapped[int] = mapped_column(Integer)  # mg/dL
    steps_walked: Mapped[int] = mapped_column(Integer)
    sleep_hours: Mapped[float] = mapped_column()


class ChatMemory(ClinicScoped, Base):
    """Backing store for the local long-term-memory fallback."""

    __tablename__ = "chat_memories"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_id)
    patient_id: Mapped[str] = mapped_column(ForeignKey("patients.id"), index=True)
    text: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)