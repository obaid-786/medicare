"""Test setup: isolated SQLite + Chroma in a temp dir, mock LLM, no Redis/Mem0."""
import os
import tempfile

_tmp = tempfile.mkdtemp()
os.environ["DATABASE_URL"] = f"sqlite:///{_tmp}/test.db"
os.environ["CHROMA_PATH"] = f"{_tmp}/chroma"
os.environ["ENCRYPTION_KEY"] = "ci-test-key"
os.environ["GROQ_API_KEY"] = ""
os.environ["MEM0_API_KEY"] = ""
os.environ["REDIS_URL"] = ""

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402


@pytest.fixture(scope="session")
def client():
    from app.main import app

    with TestClient(app) as test_client:  # runs the lifespan: tables, seed data, RAG index
        yield test_client