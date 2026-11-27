"""Cache, LLM retry policy, log redaction and input limits."""

import time

import httpx
import pytest
from groq import BadRequestError, RateLimitError

from utils import retry
from utils.cache import cache
from utils.logger import redact

_REQUEST = httpx.Request("POST", "http://llm.test")


def rate_limited(headers=None, message="rate limit"):
    return RateLimitError(message, response=httpx.Response(429, headers=headers or {}, request=_REQUEST), body=None)


class FakeChain:
    def __init__(self, errors):
        self.errors = list(errors)
        self.calls = 0

    def invoke(self, data):
        self.calls += 1
        if self.errors:
            raise self.errors.pop(0)
        return "ok"


@pytest.fixture(autouse=True)
def no_sleep(monkeypatch):
    waits = []
    monkeypatch.setattr(retry, "sleep", waits.append)
    return waits


def test_cache_ttl_and_stale_fallback():
    loads = []
    value = cache.cached("k", lambda: loads.append(1) or {"v": 1}, ttl=0.05, stale_ttl=60)
    assert value == {"v": 1}
    assert cache.cached("k", lambda: loads.append(1) or {"v": 2}, ttl=0.05, stale_ttl=60) == {"v": 1}
    assert len(loads) == 1

    time.sleep(0.1)

    def failing():
        raise RuntimeError("provider down")

    assert cache.cached("k", failing, ttl=0.05, stale_ttl=60) == {"v": 1}
    with pytest.raises(RuntimeError):
        cache.cached("never-cached", failing, ttl=1, stale_ttl=60)


def test_retry_waits_for_retry_after(no_sleep):
    chain = FakeChain([rate_limited({"retry-after": "1.5"})])
    assert retry.invoke_with_retry(chain, {}) == "ok"
    assert chain.calls == 2
    assert no_sleep == [pytest.approx(1.75)]


def test_retry_reads_wait_from_message(no_sleep):
    chain = FakeChain([rate_limited(message="Please try again in 750ms")])
    retry.invoke_with_retry(chain, {})
    assert no_sleep == [pytest.approx(1.0)]


def test_retry_gives_up_on_long_waits():
    chain = FakeChain([rate_limited({"retry-after": "3600"})])
    with pytest.raises(RateLimitError):
        retry.invoke_with_retry(chain, {})
    assert chain.calls == 1


def test_retry_gives_up_after_max_attempts():
    chain = FakeChain([rate_limited({"retry-after": "1"})] * retry.MAX_ATTEMPTS)
    with pytest.raises(RateLimitError):
        retry.invoke_with_retry(chain, {})
    assert chain.calls == retry.MAX_ATTEMPTS


def test_retry_tool_use_failed_once():
    bad = lambda: BadRequestError("tool_use_failed", response=httpx.Response(400, request=_REQUEST), body=None)  # noqa: E731
    assert retry.invoke_with_retry(FakeChain([bad()]), {}) == "ok"
    with pytest.raises(BadRequestError):
        retry.invoke_with_retry(FakeChain([bad(), bad()]), {})


def test_other_bad_requests_are_not_retried():
    chain = FakeChain([BadRequestError("invalid", response=httpx.Response(400, request=_REQUEST), body=None)])
    with pytest.raises(BadRequestError):
        retry.invoke_with_retry(chain, {})
    assert chain.calls == 1


@pytest.mark.parametrize(
    "text,secret",
    [
        ("https://fmp/quote?symbol=A&apikey=SECRET1&x=1", "SECRET1"),
        ("Authorization: Bearer abc.def-ghi", "abc.def-ghi"),
        ("password=hunter2", "hunter2"),
    ],
)
def test_log_redaction(text, secret):
    assert secret not in redact(text)


def test_chat_input_limits(client, make_user):
    headers, user = make_user()
    thread = f"{user['id']}:abc"
    assert client.post("/chat", headers=headers, json={"thread_id": thread, "query": "x" * 2001}).status_code == 422
    assert client.post("/chat", headers=headers, json={"thread_id": thread, "query": ""}).status_code == 422
    assert client.post("/chat", headers=headers, json={"thread_id": "bad id/../", "query": "hi"}).status_code == 422
    assert client.post("/jobs", headers=headers, json={"query": "x" * 2001}).status_code == 422


def test_cors_only_allows_configured_origins(client):
    allowed = client.options("/auth/login", headers={"Origin": "http://localhost:3000", "Access-Control-Request-Method": "POST"})
    assert allowed.headers.get("access-control-allow-origin") == "http://localhost:3000"
    blocked = client.options("/auth/login", headers={"Origin": "https://evil.example", "Access-Control-Request-Method": "POST"})
    assert "access-control-allow-origin" not in blocked.headers
