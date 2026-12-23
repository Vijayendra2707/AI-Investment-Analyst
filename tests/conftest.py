"""
Test setup: isolated databases, dummy API keys and no network.

Environment variables are set before any app module is imported, because
settings, databases and the logger are created at import time.
"""

import os
import socket
import tempfile
import uuid
from pathlib import Path

_TMP = Path(tempfile.mkdtemp(prefix="alphaflow-tests-"))

os.environ.update({
    "GROQ_API_KEY": "test-groq-key",
    "FMP_API_KEY": "test-fmp-key",
    "TAVILY_API_KEY": "test-tavily-key",
    "AUTH_SECRET_KEY": "test-secret-key-for-signing-tokens",
    "AUTH_DB_PATH": str(_TMP / "users.db"),
    "CACHE_DB_PATH": str(_TMP / "cache.db"),
    "LOG_FILE": str(_TMP / "test.log"),
    "CORS_ORIGINS": "http://localhost:3000",
    # Generous limits; rate-limit tests use their own limiter instances.
    "RATE_LIMIT_LOGIN": "1000",
    "RATE_LIMIT_SIGNUP": "1000",
    "RATE_LIMIT_CHAT": "1000",
    "JOB_WORKERS": "2",
    "MAX_ACTIVE_JOBS_PER_USER": "2",
})

import pytest  # noqa: E402
import yfinance  # noqa: E402


class NetworkDisabled(RuntimeError):
    pass


def _blocked(*args, **kwargs):
    raise NetworkDisabled("Network access is disabled in tests")


_LOOPBACK = {"127.0.0.1", "::1", "localhost"}
_real_connect = socket.socket.connect
_real_create_connection = socket.create_connection


def _host(address) -> str:
    return address[0] if isinstance(address, tuple) else str(address)


def _guarded_connect(self, address):
    # asyncio's event loop uses a loopback socket pair internally.
    if _host(address) in _LOOPBACK:
        return _real_connect(self, address)
    raise NetworkDisabled(f"Network access is disabled in tests ({address})")


def _guarded_create_connection(address, *args, **kwargs):
    if _host(address) in _LOOPBACK:
        return _real_create_connection(address, *args, **kwargs)
    raise NetworkDisabled(f"Network access is disabled in tests ({address})")


@pytest.fixture(autouse=True)
def no_network(monkeypatch):
    """Fail fast on any real HTTP call (requests/httpx via sockets, yfinance via curl)."""
    monkeypatch.setattr(socket, "create_connection", _guarded_create_connection)
    monkeypatch.setattr(socket.socket, "connect", _guarded_connect)
    monkeypatch.setattr(yfinance, "Ticker", _blocked)
    monkeypatch.setattr(yfinance, "Search", _blocked)
    monkeypatch.setattr(yfinance, "download", _blocked)


@pytest.fixture(autouse=True)
def clean_cache():
    from utils.cache import cache

    with cache._connect() as conn:
        conn.execute("DELETE FROM cache")
    yield


@pytest.fixture
def client():
    from fastapi.testclient import TestClient

    from api.main import app

    return TestClient(app)


@pytest.fixture
def make_user(client):
    """Creates a user; returns (headers, user dict)."""

    def _make(name: str = "Test User"):
        email = f"user-{uuid.uuid4().hex[:10]}@example.test"
        response = client.post("/auth/signup", json={"name": name, "email": email, "password": "correct-horse-1"})
        assert response.status_code == 201, response.text
        data = response.json()["data"]
        return {"Authorization": f"Bearer {data['token']}"}, {**data["user"], "password": "correct-horse-1"}

    return _make
