"""Long-term patient memory. Mem0 when MEM0_API_KEY is set, otherwise a local DB table."""
import logging
import re
from abc import ABC, abstractmethod
from functools import lru_cache

from sqlalchemy import select

from app.config import DEFAULT_CLINIC_ID, settings
from app.database import SessionLocal
from app.models import ChatMemory

logger = logging.getLogger(__name__)

CHRONIC_ALIASES = {
    "asthma": "asthma", "asthmatic": "asthma",
    "diabetes": "diabetes", "diabetic": "diabetes",
    "hypertension": "hypertension", "high blood pressure": "hypertension",
    "copd": "copd", "epilepsy": "epilepsy", "arthritis": "arthritis",
    "thyroid": "thyroid disorder", "heart disease": "heart disease", "kidney disease": "kidney disease",
}
_NEGATION = r"(?:no|not|don'?t|do not|without|never)\s+(?:have\s+|had\s+)?(?:\w+\s+){0,2}"


def extract_chronic_conditions(text: str) -> list[str]:
    """Find chronic-condition mentions, skipping simple negations ('I don't have asthma')."""
    lowered = text.lower()
    found: list[str] = []
    for alias, canonical in CHRONIC_ALIASES.items():
        if not re.search(rf"\b{re.escape(alias)}\b", lowered):
            continue
        if re.search(_NEGATION + rf"\b{re.escape(alias)}\b", lowered):
            continue
        if canonical not in found:
            found.append(canonical)
    return found


class MemoryService(ABC):
    @abstractmethod
    def add(self, patient_id: str, text: str, clinic_id: str = DEFAULT_CLINIC_ID) -> None: ...

    @abstractmethod
    def search(self, patient_id: str, query: str, clinic_id: str = DEFAULT_CLINIC_ID, limit: int = 5) -> list[str]: ...

    def chronic_conditions(self, patient_id: str, clinic_id: str = DEFAULT_CLINIC_ID) -> list[str]:
        """Union of chronic conditions found in any stored memory (robust to Mem0 rewording)."""
        found: list[str] = []
        for text in self.search(patient_id, "chronic condition", clinic_id, limit=20):
            for condition in extract_chronic_conditions(text):
                if condition not in found:
                    found.append(condition)
        return found

    def remember_from_message(self, patient_id: str, text: str, clinic_id: str = DEFAULT_CLINIC_ID) -> list[str]:
        """Store newly mentioned chronic conditions; returns the ones that were new."""
        known = set(self.chronic_conditions(patient_id, clinic_id))
        new = [c for c in extract_chronic_conditions(text) if c not in known]
        for condition in new:
            self.add(patient_id, f"Chronic condition: {condition}", clinic_id)
        return new


class LocalMemory(MemoryService):
    def add(self, patient_id: str, text: str, clinic_id: str = DEFAULT_CLINIC_ID) -> None:
        with SessionLocal() as db:
            db.add(ChatMemory(clinic_id=clinic_id, patient_id=patient_id, text=text))
            db.commit()

    def search(self, patient_id: str, query: str, clinic_id: str = DEFAULT_CLINIC_ID, limit: int = 5) -> list[str]:
        tokens = set(re.findall(r"[a-z0-9]+", query.lower()))
        with SessionLocal() as db:
            rows = db.scalars(
                select(ChatMemory)
                .where(ChatMemory.clinic_id == clinic_id, ChatMemory.patient_id == patient_id)
                .order_by(ChatMemory.created_at.desc())
                .limit(200)
            ).all()
        scored = [(len(tokens & set(re.findall(r"[a-z0-9]+", r.text.lower()))), r.text) for r in rows]
        ranked = sorted(scored, key=lambda pair: pair[0], reverse=True)
        return [text for score, text in ranked if score > 0][:limit]


class Mem0Memory(MemoryService):
    """Mem0 cloud memory with a write-through local copy (also the fallback on any API error)."""

    def __init__(self, api_key: str) -> None:
        from mem0 import MemoryClient  # imported lazily: only needed when a key is configured

        self._client = MemoryClient(api_key=api_key)
        self._local = LocalMemory()

    @staticmethod
    def _user(clinic_id: str, patient_id: str) -> str:
        return f"{clinic_id}:{patient_id}"

    def add(self, patient_id: str, text: str, clinic_id: str = DEFAULT_CLINIC_ID) -> None:
        self._local.add(patient_id, text, clinic_id)
        try:
            self._client.add([{"role": "user", "content": text}], user_id=self._user(clinic_id, patient_id))
        except Exception as exc:  # noqa: BLE001
            logger.warning("Mem0 add failed (%s); kept local copy only", exc)

    def search(self, patient_id: str, query: str, clinic_id: str = DEFAULT_CLINIC_ID, limit: int = 5) -> list[str]:
        results = self._local.search(patient_id, query, clinic_id, limit)
        try:
            raw = self._client.search(query, user_id=self._user(clinic_id, patient_id))
            items = raw.get("results", []) if isinstance(raw, dict) else raw
            for item in items:
                memory = item.get("memory")
                if memory and memory not in results:
                    results.append(memory)
        except Exception as exc:  # noqa: BLE001
            logger.warning("Mem0 search failed (%s); using local memory only", exc)
        return results[:limit]


@lru_cache(maxsize=1)
def get_memory() -> MemoryService:
    if settings.mem0_api_key:
        try:
            return Mem0Memory(settings.mem0_api_key)
        except Exception as exc:  # noqa: BLE001
            logger.warning("Mem0 unavailable (%s); using local memory", exc)
    return LocalMemory()