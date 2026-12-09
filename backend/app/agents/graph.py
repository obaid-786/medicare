"""LangGraph wiring: Router -> {Diagnostic -> Safety Critic -> (Recommendation | Handoff), Lab,
Doctor Assistant, Handoff}. Node names carry an _agent suffix because LangGraph forbids node names
that equal state keys (e.g. 'recommendation')."""
import logging
from typing import Any

from langchain_core.messages import AIMessage, HumanMessage
from langgraph.graph import END, StateGraph

from app.agents.nodes import (
    diagnostic_node,
    doctor_assistant_node,
    handoff_node,
    lab_node,
    recommendation_node,
    router_node,
    safety_critic_node,
)
from app.agents.state import AgentState

logger = logging.getLogger(__name__)
FALLBACK_REPLY = "Sorry, I could not process that. Please try rephrasing."


def build_graph() -> Any:
    graph = StateGraph(AgentState)
    graph.add_node("router_agent", router_node)
    graph.add_node("diagnostic_agent", diagnostic_node)
    graph.add_node("safety_critic_agent", safety_critic_node)
    graph.add_node("recommendation_agent", recommendation_node)
    graph.add_node("lab_agent", lab_node)
    graph.add_node("doctor_assistant_agent", doctor_assistant_node)
    graph.add_node("handoff_agent", handoff_node)

    graph.set_entry_point("router_agent")
    graph.add_conditional_edges(
        "router_agent",
        lambda state: state["intent"],
        {
            "diagnostic": "diagnostic_agent",
            "lab": "lab_agent",
            "doctor_assistant": "doctor_assistant_agent",
            "handoff": "handoff_agent",
        },
    )
    graph.add_edge("diagnostic_agent", "safety_critic_agent")
    graph.add_conditional_edges(
        "safety_critic_agent",
        lambda state: "handoff_agent" if state.get("handoff_required") else "recommendation_agent",
        {"handoff_agent": "handoff_agent", "recommendation_agent": "recommendation_agent"},
    )
    for terminal in ("recommendation_agent", "lab_agent", "doctor_assistant_agent", "handoff_agent"):
        graph.add_edge(terminal, END)
    return graph.compile()


compiled_graph = build_graph()


def run_chat_turn(
    *,
    clinic_id: str,
    patient_id: str,
    transcript: list[dict[str, str]],
    forced_intent: str | None = None,
) -> dict[str, Any]:
    """Run one turn (blocking; call from a worker thread). Returns ONLY public fields, so internal
    values such as diagnostic confidence can never leak to a client."""
    messages = [
        HumanMessage(content=t["text"]) if t["role"] == "user" else AIMessage(content=t["text"])
        for t in transcript[-12:]
    ]
    result = compiled_graph.invoke({
        "messages": messages,
        "clinic_id": clinic_id,
        "patient_id": patient_id,
        "transcript": transcript[-20:],
        "forced_intent": forced_intent,
        "safety_flags": [],
        "handoff_required": False,
    })
    return {
        "reply": result.get("reply") or FALLBACK_REPLY,
        "handoff": bool(result.get("handoff_required")),
    }