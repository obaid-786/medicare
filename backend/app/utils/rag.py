"""Guideline retrieval: ChromaDB with a tiny hashing embedder (no model download, low RAM).
Falls back to an in-process cosine search if Chroma is unavailable."""
import hashlib
import logging
import math
import re
from functools import lru_cache

import chromadb
from chromadb import Documents, EmbeddingFunction, Embeddings
from chromadb.config import Settings as ChromaSettings

from app.config import settings
from app.utils.guidelines import GUIDELINES

logger = logging.getLogger(__name__)

DIM = 384
_TOKEN = re.compile(r"[a-z0-9]+")
_STOP = frozenset("a an the and or of to in for with is are on at by be as it this that".split())


def embed_text(text: str) -> list[float]:
    """Signed feature hashing of a bag of words into a 384-dim unit vector."""
    vector = [0.0] * DIM
    for token in _TOKEN.findall(text.lower()):
        if token in _STOP:
            continue
        digest = int(hashlib.md5(token.encode()).hexdigest(), 16)
        vector[digest % DIM] += 1.0 if (digest >> 100) & 1 else -1.0
    norm = math.sqrt(sum(v * v for v in vector)) or 1.0
    return [v / norm for v in vector]


class HashingEmbeddingFunction(EmbeddingFunction[Documents]):
    def __call__(self, input: Documents) -> Embeddings:  # noqa: A002 - signature fixed by chromadb
        return [embed_text(text) for text in input]


def age_band(age: int) -> str:
    return "child" if age < 18 else "senior" if age >= 65 else "adult"


def _applies(item: dict, age: int, gender: str) -> bool:
    return item["age_min"] <= age <= item["age_max"] and item["gender"] in ("any", gender.strip().lower())


class GuidelineStore:
    COLLECTION = "guidelines"

    def __init__(self) -> None:
        self._collection = None
        self._vectors = {g["id"]: embed_text(f'{g["disease"]} {g["text"]}') for g in GUIDELINES}
        try:
            self._init_chroma()
        except Exception as exc:  # noqa: BLE001 - never block startup on the RAG layer
            logger.warning("ChromaDB unavailable (%s); using in-memory guideline search", exc)

    def _init_chroma(self) -> None:
        chroma_settings = ChromaSettings(anonymized_telemetry=False)
        if settings.chroma_mode == "http":
            client = chromadb.HttpClient(host=settings.chroma_host, port=settings.chroma_port, settings=chroma_settings)
        else:
            client = chromadb.PersistentClient(path=settings.chroma_path, settings=chroma_settings)
        collection = client.get_or_create_collection(
            self.COLLECTION, embedding_function=HashingEmbeddingFunction(), metadata={"hnsw:space": "cosine"}
        )
        if collection.count() == 0:  # ephemeral disks: rebuild from seed data on every cold start
            collection.add(
                ids=[g["id"] for g in GUIDELINES],
                documents=[f'{g["disease"]}. {g["text"]}' for g in GUIDELINES],
                metadatas=[{k: g[k] for k in ("disease", "source", "age_min", "age_max", "gender", "text")}
                           for g in GUIDELINES],
            )
        self._collection = collection

    def _query_chroma(self, query: str, disease: str) -> list[dict]:
        col = self._collection
        n = min(6, col.count())
        result = col.query(query_texts=[query], n_results=n, where={"disease": disease})
        if not result["ids"][0]:  # unknown disease: search everything
            result = col.query(query_texts=[query], n_results=n)
        return [{"id": i, **m} for i, m in zip(result["ids"][0], result["metadatas"][0])]

    def _query_memory(self, query: str, disease: str) -> list[dict]:
        qv = embed_text(query)
        scored = []
        for g in GUIDELINES:
            similarity = sum(a * b for a, b in zip(qv, self._vectors[g["id"]]))
            scored.append((similarity + (1.0 if g["disease"] == disease else 0.0), g))
        scored.sort(key=lambda pair: pair[0], reverse=True)
        return [g for _, g in scored[:6]]

    def search(self, disease: str, age: int, gender: str, k: int = 2) -> list[dict]:
        """Top-k guidelines for a disease, preferring ones that fit the patient's age band and gender."""
        query = f"{disease} guidelines for {age_band(age)} {gender}"
        try:
            candidates = self._query_chroma(query, disease) if self._collection else self._query_memory(query, disease)
        except Exception as exc:  # noqa: BLE001
            logger.warning("Chroma query failed (%s); falling back to in-memory search", exc)
            candidates = self._query_memory(query, disease)
        applicable = [c for c in candidates if _applies(c, age, gender)]
        return (applicable or candidates)[:k]


@lru_cache(maxsize=1)
def get_store() -> GuidelineStore:
    return GuidelineStore()
    