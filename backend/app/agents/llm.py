"""LLM factory: ChatGroq when GROQ_API_KEY is set, otherwise a deterministic MockLLM."""
import logging
import re
from functools import lru_cache
from typing import Any

from langchain_core.messages import AIMessage, BaseMessage, HumanMessage, SystemMessage

from app.agents.safety_rules import find_dangerous_flags, find_emergency_flags
from app.config import settings

logger = logging.getLogger(__name__)

INTENTS = ("handoff", "lab", "doctor_assistant", "diagnostic")

_INTENT_KEYWORDS: dict[str, tuple[str, ...]] = {
    "handoff": ("human", "real person", "agent", "representative", "staff", "operator", "nurse",
                "talk to someone", "speak to someone"),
    "lab": ("lab", "blood test", "cbc", "hba1c", "cholesterol", "lipid", "hemoglobin", "haemoglobin",
            "thyroid", "tsh", "creatinine", "urine test", "test result", "report"),
    "doctor_assistant": ("summarize", "summarise", "summary", "abnormal", "my records", "my vitals"),
}
_INTENT_REGEX = {
    intent: re.compile(r"\b(?:" + "|".join(re.escape(k) for k in kws) + r")s?\b")
    for intent, kws in _INTENT_KEYWORDS.items()
}

_LAB_KB: list[tuple[tuple[str, ...], str]] = [
    (("cbc", "blood count", "hemoglobin", "haemoglobin"),
     "A complete blood count (CBC) measures red cells, white cells and platelets. It helps check for anaemia, "
     "infection and clotting problems. No special preparation is usually needed."),
    (("lipid", "cholesterol"),
     "A lipid panel measures total cholesterol, LDL, HDL and triglycerides to estimate heart-disease risk. "
     "Many labs ask you to fast for 9-12 hours first, so follow your lab's instructions."),
    (("hba1c", "a1c"),
     "HbA1c reflects your average blood sugar over about 3 months and needs no fasting. Below 5.7% is usually "
     "normal, 5.7-6.4% is the prediabetes range and 6.5% or above suggests diabetes, which a doctor must confirm."),
    (("glucose", "sugar"),
     "A fasting glucose test measures blood sugar after 8 hours without food. Your doctor compares it with "
     "reference ranges and may order an HbA1c test to confirm."),
    (("thyroid", "tsh"),
     "A TSH test checks how well your thyroid is working. It is usually a simple blood draw with no fasting."),
    (("liver", "lft", "sgpt", "alt"),
     "Liver function tests measure enzymes and proteins in your blood to check liver health. Tell your doctor "
     "about any medicines you take before the test."),
    (("kidney", "creatinine", "urea"),
     "Creatinine and urea tests show how well your kidneys filter waste. Staying hydrated before the test helps."),
    (("urine",),
     "A urine test can detect infection, kidney problems and high sugar. A clean-catch midstream sample gives "
     "the most reliable result."),
]
_LAB_DEFAULT = (
    "Lab tests help your doctor check how your body is working. Ask me about a specific test such as a CBC, "
    "lipid panel, HbA1c, thyroid or kidney test and I can explain what it measures and how to prepare."
)


def keyword_intent(text: str) -> str:
    lowered = text.lower()
    for intent in ("handoff", "lab", "doctor_assistant"):
        if _INTENT_REGEX[intent].search(lowered):
            return intent
    return "diagnostic"


def lab_answer(text: str) -> str:
    lowered = text.lower()
    for keywords, answer in _LAB_KB:
        if any(re.search(rf"\b{re.escape(k)}\b", lowered) for k in keywords):
            return answer + " Your doctor will interpret your personal results."
    return _LAB_DEFAULT


class MockLLM:
    """Deterministic stand-in exposing the same `invoke(messages)` interface as ChatGroq.
    The task is read from a '[TASK:name]' tag at the start of the system message."""

    def invoke(self, messages: list[BaseMessage], **_: Any) -> AIMessage:
        system, user = str(messages[0].content), str(messages[-1].content)
        match = re.match(r"\[TASK:(\w+)\]", system)
        task = match.group(1) if match else ""
        if task == "router":
            text = keyword_intent(user)
        elif task == "lab":
            text = lab_answer(user)
        elif task == "draft":
            condition = re.search(r"CONDITION:\s*(.+)", user)
            name = condition.group(1).strip() if condition else "an unclear condition"
            text = (f"Your symptoms may be consistent with {name}. This is not a diagnosis, so please monitor "
                    "how you feel and see a doctor if symptoms persist or get worse.")
        elif task == "safety":
            flags = find_emergency_flags(user) + find_dangerous_flags(user)
            text = "UNSAFE: " + ", ".join(flags) if flags else "SAFE"
        elif task == "assistant":
            text = "Summary for physician review (auto-generated, demo):\n" + user
        else:
            text = user
        return AIMessage(content=text)


_MOCK = MockLLM()


@lru_cache(maxsize=1)
def get_llm() -> Any:
    if settings.groq_api_key:
        try:
            from langchain_groq import ChatGroq

            return ChatGroq(model=settings.groq_model, api_key=settings.groq_api_key,
                            temperature=0.2, max_tokens=600, timeout=20, max_retries=1)
        except Exception as exc:  # noqa: BLE001
            logger.warning("ChatGroq init failed (%s); using MockLLM", exc)
    return _MOCK


def _messages(task: str, system: str, user: str, tagged: bool) -> list[BaseMessage]:
    system_text = f"[TASK:{task}] {system}" if tagged else system
    return [SystemMessage(content=system_text), HumanMessage(content=user)]


def ask(task: str, system: str, user: str) -> str:
    """Single-turn helper. Any LLM failure (rate limit, network) degrades to the MockLLM."""
    llm = get_llm()
    try:
        content = llm.invoke(_messages(task, system, user, tagged=isinstance(llm, MockLLM))).content
        text = content.strip() if isinstance(content, str) else str(content).strip()
        if text:
            return text
    except Exception as exc:  # noqa: BLE001
        logger.warning("LLM call failed for task=%s (%s); using MockLLM", task, exc)
    return str(_MOCK.invoke(_messages(task, system, user, tagged=True)).content)