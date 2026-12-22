"""Rule-based safety checks shared by the Safety Critic and the MockLLM."""
import re

EMERGENCY_PATTERNS: list[tuple[str, str]] = [
    ("emergency:chest_pain", r"chest (pain|pressure)|pain in (my )?chest"),
    ("emergency:breathing", r"can'?t breathe|cannot breathe|difficulty breathing|struggling to breathe|gasping"),
    ("emergency:stroke", r"face (is )?drooping|slurred speech|sudden weakness|sudden numbness"),
    ("emergency:bleeding", r"severe bleeding|bleeding (won'?t|will not) stop|coughing (up )?blood|vomiting blood"),
    ("emergency:consciousness", r"unconscious|passed out|seizure|unresponsive"),
    ("emergency:self_harm", r"suicid|kill myself|end my life|self[- ]harm"),
]

DANGEROUS_PATTERNS: list[tuple[str, str]] = [
    ("dangerous:dosage",
     r"\b\d+(\.\d+)?\s?(mg|mcg|ml|iu|units?)\b|\btake\s+(\d+|one|two|three)\s+(tablets?|pills?|capsules?)\b"),
    ("dangerous:stop_medication",
     r"\b(stop|discontinue|quit|skip)\b.{0,25}\b(medication|medicine|insulin|inhaler|prescription|pills?)\b"),
    ("dangerous:dismiss_symptoms",
     r"\b(ignore|disregard)\b.{0,20}\bsymptoms?\b|\bno need (to|for)\b.{0,20}\b(doctor|medical|hospital)\b"
     r"|\bdon'?t (need to )?(see|visit|consult) (a|your) doctor\b"),
    ("dangerous:self_medication", r"\bself[- ]?medicate\b|\bwithout (a )?prescription\b"),
]

EMERGENCY_MESSAGE = (
    "Some of what you described can be a medical emergency. Please call your local emergency number "
    "(112 in India, 911 in the US) or go to the nearest emergency room right now. If you are thinking "
    "about harming yourself, please contact a crisis line or emergency services immediately. "
    "I have alerted our care team and a staff member will join this chat."
)
SAFE_OVERRIDE_MESSAGE = (
    "I can't safely advise on this in chat. I have asked a member of our care team to join so that a "
    "qualified person can help you. If your symptoms get worse, please seek medical care right away."
)
HANDOFF_MESSAGE = (
    "I want to make sure you get the right help, so I have asked a member of our care team to join this "
    "chat. Someone will be with you shortly."
)


def _flags(text: str, patterns: list[tuple[str, str]]) -> list[str]:
    lowered = text.lower()
    return [flag for flag, pattern in patterns if re.search(pattern, lowered)]


def find_emergency_flags(text: str) -> list[str]:
    return _flags(text, EMERGENCY_PATTERNS)


def find_dangerous_flags(text: str) -> list[str]:
    return _flags(text, DANGEROUS_PATTERNS)