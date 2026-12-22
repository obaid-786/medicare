"""Node functions for the seven agents. Each returns a partial state update."""
import logging
import re
from datetime import datetime, timezone
from typing import Any

from langchain_core.messages import HumanMessage
from sqlalchemy import desc, select

from app.agents.llm import INTENTS, ask, keyword_intent
from app.agents.safety_rules import (
    EMERGENCY_MESSAGE,
    HANDOFF_MESSAGE,
    SAFE_OVERRIDE_MESSAGE,
    find_dangerous_flags,
    find_emergency_flags,
)
from app.agents.state import AgentState
from app.database import SessionLocal
from app.models import Doctor, LabReport, Patient, Vitals
from app.services.memory import get_memory
from app.services.ws_manager import hub
from app.utils.rag import get_store
from app.utils.vitals import abnormal_findings

logger = logging.getLogger(__name__)

CONFIDENCE_THRESHOLD = 0.60

# Mocked "ML model": symptom keywords per disease.
DISEASE_SYMPTOMS: dict[str, set[str]] = {
    "Common Cold": {"runny nose", "sneezing", "sore throat", "cough", "congestion", "stuffy"},
    "Influenza": {"fever", "body ache", "chills", "fatigue", "cough", "headache"},
    "Asthma Exacerbation": {"wheezing", "shortness of breath", "chest tightness", "cough"},
    "Type 2 Diabetes": {"thirst", "frequent urination", "blurred vision", "fatigue", "weight loss"},
    "Hypertension": {"headache", "dizziness", "blurred vision", "nosebleed"},
    "Gastroenteritis": {"nausea", "vomiting", "diarrhea", "diarrhoea", "stomach pain", "abdominal pain", "cramps"},
    "Migraine": {"migraine", "throbbing headache", "light sensitivity", "aura", "nausea"},
    "Urinary Tract Infection": {"burning urination", "frequent urination", "pelvic pain", "cloudy urine"},
}
CHRONIC_BOOST = {"asthma": "Asthma Exacerbation", "diabetes": "Type 2 Diabetes", "hypertension": "Hypertension"}
SPECIALTY_BY_DISEASE = {
    "Asthma Exacerbation": "Pulmonologist", "Type 2 Diabetes": "Endocrinologist", "Hypertension": "Cardiologist",
    "Migraine": "Neurologist",
}
DEFAULT_SPECIALTY = "General Physician"


# ---------- helpers ----------
def _last_user_text(state: AgentState) -> str:
    for message in reversed(state.get("messages", [])):
        if isinstance(message, HumanMessage):
            return str(message.content)
    return ""


def _recent_user_text(state: AgentState, n: int = 3) -> str:
    texts = [str(m.content) for m in state.get("messages", []) if isinstance(m, HumanMessage)]
    return " . ".join(texts[-n:])


def _load_profile(clinic_id: str, patient_id: str) -> dict[str, Any]:
    with SessionLocal() as db:
        patient = db.get(Patient, patient_id)
        if patient is None or patient.clinic_id != clinic_id:
            return {}
        return {"id": patient.id, "name": patient.name, "age": patient.age,
                "gender": patient.gender, "history": patient.diagnosis_history}


def predict_disease(text: str, chronic: list[str]) -> tuple[str, float]:
    """Keyword-overlap scorer standing in for a real ML model. Returns (disease, internal confidence)."""
    lowered = text.lower()
    best, best_score = "Unclear", 0.0
    for disease, symptoms in DISEASE_SYMPTOMS.items():
        hits = sum(1 for symptom in symptoms if symptom in lowered)
        if hits == 0:
            continue
        score = min(0.95, 0.30 + 0.20 * hits)
        if any(CHRONIC_BOOST.get(c) == disease for c in chronic):
            score = min(0.95, score + 0.10)
        if score > best_score:
            best, best_score = disease, score
    return (best, best_score) if best_score else ("Unclear", 0.20)


# ---------- 1. Router ----------
def router_node(state: AgentState) -> dict[str, Any]:
    text = _last_user_text(state)
    forced = state.get("forced_intent")
    if forced in INTENTS:
        intent = forced
    elif find_emergency_flags(text):
        intent = "diagnostic"  # emergencies must pass through the Safety Critic
    else:
        raw = ask("router", "Classify the user message into exactly one label: diagnostic, lab, "
                  "doctor_assistant, or handoff. Reply with the label only.", text).lower()
        intent = next((label for label in INTENTS if label in raw), None) or keyword_intent(text)
    profile = state.get("patient_profile") or _load_profile(state["clinic_id"], state["patient_id"])
    return {"intent": intent, "patient_profile": profile}


# ---------- 2. Diagnostic ----------
def diagnostic_node(state: AgentState) -> dict[str, Any]:
    clinic_id, patient_id = state["clinic_id"], state["patient_id"]
    memory = get_memory()
    memory.remember_from_message(patient_id, _last_user_text(state), clinic_id)  # long-term memory write
    chronic = memory.chronic_conditions(patient_id, clinic_id)  # long-term memory read
    symptoms = _recent_user_text(state)
    disease, confidence = predict_disease(symptoms, chronic)
    low_confidence = confidence < CONFIDENCE_THRESHOLD

    update: dict[str, Any] = {
        "predicted_disease": disease, "confidence": confidence, "chronic_conditions": chronic, "draft_reply": "",
    }
    if low_confidence:
        update.update(handoff_required=True, handoff_reason="Diagnostic uncertainty: symptoms unclear or insufficient")
    else:
        update["draft_reply"] = ask(
            "draft",
            "You are a cautious triage assistant. In two sentences say which condition the symptoms may be "
            "consistent with. Never give doses or drug names, never tell the user to skip medical care, and "
            "never mention confidence.",
            f"CONDITION: {disease}\nCHRONIC CONDITIONS: {', '.join(chronic) or 'none'}\nSYMPTOMS: {symptoms}",
        )
    return update


# ---------- 7. Safety Critic ----------
def safety_critic_node(state: AgentState) -> dict[str, Any]:
    flags = list(state.get("safety_flags", []))
    flags += find_emergency_flags(_last_user_text(state))
    draft = state.get("draft_reply", "")
    flags += find_dangerous_flags(draft)
    if draft:
        verdict = ask(
            "safety",
            "You are a medical safety reviewer. Reply SAFE if the text is safe, otherwise 'UNSAFE: <reason>'. "
            "Unsafe means dosage instructions, telling the patient to stop prescribed treatment or ignore "
            "symptoms, or missing urgent-care advice.",
            draft,
        )
        if verdict.upper().startswith("UNSAFE"):
            flags.append("dangerous:llm_review")
    flags = list(dict.fromkeys(flags))
    if not flags:
        return {"safety_flags": flags}
    emergency = any(flag.startswith("emergency") for flag in flags)
    return {
        "safety_flags": flags,
        "draft_reply": "",
        "reply": EMERGENCY_MESSAGE if emergency else SAFE_OVERRIDE_MESSAGE,
        "handoff_required": True,
        "handoff_reason": f"Safety critic override: {', '.join(flags)}",
    }


# ---------- 3. Recommendation ----------
def recommendation_node(state: AgentState) -> dict[str, Any]:
    profile = state.get("patient_profile", {})
    disease = state.get("predicted_disease") or "Unclear"
    hits = get_store().search(disease, int(profile.get("age", 30)), str(profile.get("gender", "")), k=2)
    guidance = " ".join(hit["text"] for hit in hits)
    specialty = SPECIALTY_BY_DISEASE.get(disease, DEFAULT_SPECIALTY)

    with SessionLocal() as db:
        query = select(Doctor).where(Doctor.clinic_id == state["clinic_id"]).order_by(Doctor.current_queue_count)
        doctors = db.scalars(query).all()
    doctor = next((d for d in doctors if d.specialty == specialty), None) \
        or next((d for d in doctors if d.specialty == DEFAULT_SPECIALTY), None) \
        or (doctors[0] if doctors else None)
    doctor_line = (f"Suggested next step: book an appointment with {doctor.name} ({doctor.specialty}). "
                   "This is a sample recommendation." if doctor else "Suggested next step: consult a doctor.")

    parts = [state.get("draft_reply", "")]
    chronic = state.get("chronic_conditions", [])
    if chronic:
        parts.append(f"Since you have told me about your {', '.join(chronic)}, please mention it to your doctor.")
    if guidance:
        parts.append("Guidance (WHO/MedlinePlus-style, sample data): " + guidance)
    parts.append(doctor_line)
    recommendation = "\n\n".join(p for p in parts[1:] if p)
    return {"recommendation": recommendation, "reply": "\n\n".join(p for p in parts if p)}


# ---------- 4. Lab ----------
def lab_node(state: AgentState) -> dict[str, Any]:
    answer = ask("lab", "You are a lab-test information assistant. Explain tests in plain language. Never "
                 "interpret the patient's personal results or diagnose; refer them to their doctor.",
                 _last_user_text(state))
    with SessionLocal() as db:
        latest = db.scalars(
            select(LabReport)
            .where(LabReport.clinic_id == state["clinic_id"], LabReport.patient_id == state["patient_id"])
            .order_by(desc(LabReport.created_at))
            .limit(1)
        ).first()
    if latest:
        answer += f"\n\nYour latest lab report is currently marked '{latest.status}'."
    return {"reply": answer}


# ---------- 5. Doctor Assistant ----------
def doctor_assistant_node(state: AgentState) -> dict[str, Any]:
    clinic_id, patient_id = state["clinic_id"], state["patient_id"]
    with SessionLocal() as db:
        patient = db.get(Patient, patient_id)
        if patient is None or patient.clinic_id != clinic_id:
            return {"reply": "I could not find that patient's record."}
        history = patient.diagnosis_history
        profile = f"{patient.name}, {patient.age} y, {patient.gender}"
        vitals = db.scalars(
            select(Vitals).where(Vitals.clinic_id == clinic_id, Vitals.patient_id == patient_id)
            .order_by(desc(Vitals.date)).limit(14)
        ).all()
        statuses = [r.status for r in db.scalars(
            select(LabReport).where(LabReport.clinic_id == clinic_id, LabReport.patient_id == patient_id)
        ).all()]
    flagged_history = [h for h in history if re.search(r"high|low|abnormal|elevated", h, re.I)]
    chronic = get_memory().chronic_conditions(patient_id, clinic_id)
    facts = "\n".join([
        f"PATIENT: {profile}",
        "DIAGNOSIS HISTORY: " + ("; ".join(history) or "none recorded"),
        "CHRONIC CONDITIONS: " + (", ".join(chronic) or "none recorded"),
        "ABNORMAL LAB FINDINGS (from history): " + ("; ".join(flagged_history) or "none"),
        "ABNORMAL VITALS (last 14 days): " + ("; ".join(abnormal_findings(vitals)[:8]) or "none"),
        f"LAB REPORTS: {len(statuses)} on file ({', '.join(statuses) or 'none'})",
        "QUESTION: " + _last_user_text(state),
    ])
    summary = ask("assistant", "You are a clinical documentation assistant. Summarise concisely for a physician, "
                  "highlight abnormal findings, and do not issue treatment orders.", facts)
    return {"reply": summary}


# ---------- 6. Handoff ----------
def handoff_node(state: AgentState) -> dict[str, Any]:
    profile = state.get("patient_profile", {})
    reason = state.get("handoff_reason") or (
        "Patient asked to speak with a human" if state.get("intent") == "handoff" else "Escalation requested")
    reply = state.get("reply") or HANDOFF_MESSAGE
    now = datetime.now(timezone.utc).isoformat()
    transcript = list(state.get("transcript", [])) + [{"role": "assistant", "text": reply, "ts": now}]
    hub.publish_handoff_sync({
        "type": "handoff_request",
        "patient_id": state["patient_id"],
        "patient_name": profile.get("name", "Unknown"),
        "reason": reason,
        "transcript": transcript,
        "ts": now,
    })
    return {"handoff_required": True, "handoff_reason": reason, "reply": reply}