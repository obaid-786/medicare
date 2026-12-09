"""Shared state flowing through the LangGraph agents."""
from typing import Annotated, Any, TypedDict

from langchain_core.messages import BaseMessage
from langgraph.graph.message import add_messages


class AgentState(TypedDict, total=False):
    messages: Annotated[list[BaseMessage], add_messages]
    clinic_id: str
    patient_id: str
    patient_profile: dict[str, Any]
    forced_intent: str | None  # set by the doctor-assistant endpoint to bypass routing
    intent: str
    transcript: list[dict[str, str]]  # [{role, text, ts}] sent to employees on handoff
    chronic_conditions: list[str]
    predicted_disease: str | None
    confidence: float  # INTERNAL ONLY - never returned to users
    draft_reply: str
    recommendation: str | None
    handoff_required: bool
    handoff_reason: str | None
    safety_flags: list[str]
    reply: str