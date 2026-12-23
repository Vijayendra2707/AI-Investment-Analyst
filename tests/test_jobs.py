"""Background jobs: lifecycle, progress stages, cancel, retry, limits and recovery."""

import sqlite3
import threading
import time

import pytest

from services.job_service import JobService, job_service


def wait_for(client, headers, job_id, statuses=("succeeded", "failed", "cancelled"), timeout=10):
    deadline = time.time() + timeout
    while time.time() < deadline:
        job = client.get(f"/jobs/{job_id}", headers=headers).json()["data"]
        if job["status"] in statuses:
            return job
        time.sleep(0.05)
    raise AssertionError(f"job stuck in {job['status']}")


@pytest.fixture
def fake_graph(monkeypatch):
    """Stub the LangGraph run: report two agent stages, then return a payload."""
    import services.job_service as js

    gate = threading.Event()
    gate.set()

    def stream_chat(thread_id, query, on_task=None, should_stop=None):
        on_task("IntentAgent", "start", None)
        on_task("IntentAgent", "end", None)
        on_task("InvestmentGraph", "start", None)  # container node: not shown
        on_task("NewsAgent", "start", None)
        gate.wait(5)
        if should_stop and should_stop():
            return None
        on_task("NewsAgent", "end", None)
        return {"final": True, "query": query}

    monkeypatch.setattr(js.graph_service, "stream_chat", stream_chat)
    monkeypatch.setattr(js, "build_payload", lambda final: {"workflow": "news", "companies": [], "response": {}, "details": {}})
    return gate


def test_job_runs_and_records_stages(client, make_user, fake_graph):
    headers, _ = make_user()
    job = client.post("/jobs", headers=headers, json={"query": "Latest news on NVIDIA"}).json()["data"]
    assert job["status"] in ("queued", "running")

    done = wait_for(client, headers, job["id"])
    assert done["status"] == "succeeded"
    assert done["result"]["workflow"] == "news"
    assert [(s["key"], s["status"]) for s in done["stages"]] == [("IntentAgent", "done"), ("NewsAgent", "done")]

    conversation = client.get(f"/conversations/{job['conversation_id']}", headers=headers).json()["data"]
    assert conversation["title"] == "Latest news on NVIDIA"
    assert [t["status"] for t in conversation["turns"]] == ["succeeded"]


def test_events_stream_ends_with_done(client, make_user, fake_graph):
    headers, _ = make_user()
    job = client.post("/jobs", headers=headers, json={"query": "q"}).json()["data"]
    events = []
    with client.stream("GET", f"/jobs/{job['id']}/events", headers=headers) as response:
        assert response.headers["content-type"].startswith("text/event-stream")
        for line in response.iter_lines():
            if line.startswith("event:"):
                events.append(line.split(":", 1)[1].strip())
    assert events[-1] == "done"


def test_cancel_is_immediate_and_sticks(client, make_user, fake_graph):
    fake_graph.clear()  # hold the run inside NewsAgent
    headers, _ = make_user()
    job = client.post("/jobs", headers=headers, json={"query": "q"}).json()["data"]
    wait_for(client, headers, job["id"], statuses=("running",))
    time.sleep(0.1)

    cancelled = client.post(f"/jobs/{job['id']}/cancel", headers=headers).json()["data"]
    assert cancelled["status"] == "cancelled"
    assert all(s["status"] != "running" for s in cancelled["stages"])

    fake_graph.set()  # let the worker finish; its result must be discarded
    time.sleep(0.3)
    final = client.get(f"/jobs/{job['id']}", headers=headers).json()["data"]
    assert final["status"] == "cancelled" and final["result"] is None


def test_retry_reruns_same_turn(client, make_user, fake_graph):
    headers, _ = make_user()
    job = client.post("/jobs", headers=headers, json={"query": "q"}).json()["data"]
    wait_for(client, headers, job["id"])
    again = client.post(f"/jobs/{job['id']}/retry", headers=headers).json()["data"]
    assert again["id"] == job["id"]
    assert wait_for(client, headers, job["id"])["status"] == "succeeded"
    turns = client.get(f"/conversations/{job['conversation_id']}", headers=headers).json()["data"]["turns"]
    assert len(turns) == 1


def test_active_job_limit(client, make_user, fake_graph):
    fake_graph.clear()
    headers, _ = make_user()
    first = client.post("/jobs", headers=headers, json={"query": "1"}).json()["data"]
    client.post("/jobs", headers=headers, json={"query": "2"})
    third = client.post("/jobs", headers=headers, json={"query": "3"})
    assert third.status_code == 429
    fake_graph.set()
    wait_for(client, headers, first["id"])


def test_follow_up_goes_to_same_conversation(client, make_user, fake_graph):
    headers, _ = make_user()
    first = client.post("/jobs", headers=headers, json={"query": "Analyze NVIDIA"}).json()["data"]
    wait_for(client, headers, first["id"])
    second = client.post("/jobs", headers=headers, json={"query": "Latest news", "conversation_id": first["conversation_id"]}).json()["data"]
    wait_for(client, headers, second["id"])
    listing = client.get("/conversations", headers=headers).json()["data"]
    assert len(listing) == 1 and listing[0]["turn_count"] == 2


def test_failed_run_reports_error(client, make_user, monkeypatch):
    import services.job_service as js

    def boom(*args, **kwargs):
        raise RuntimeError("graph crashed")

    monkeypatch.setattr(js.graph_service, "stream_chat", boom)
    headers, _ = make_user()
    job = client.post("/jobs", headers=headers, json={"query": "q"}).json()["data"]
    failed = wait_for(client, headers, job["id"])
    assert failed["status"] == "failed"
    assert "graph crashed" not in failed["error"], "internal errors aren't shown to users"


def test_delete_conversation_removes_turns(client, make_user, fake_graph):
    headers, _ = make_user()
    job = client.post("/jobs", headers=headers, json={"query": "q"}).json()["data"]
    wait_for(client, headers, job["id"])
    assert client.delete(f"/conversations/{job['conversation_id']}", headers=headers).status_code == 200
    assert client.get(f"/jobs/{job['id']}", headers=headers).status_code == 404


def test_restart_marks_running_jobs_interrupted(tmp_path):
    db = tmp_path / "jobs.db"
    JobService(db)
    with sqlite3.connect(db) as conn:
        conn.execute(
            "INSERT INTO analysis_jobs (id, conversation_id, user_id, query, status, created_at, updated_at) "
            "VALUES ('j', 'c', 'u', 'q', 'running', 1, 1)"
        )
    JobService(db)
    with sqlite3.connect(db) as conn:
        status, error = conn.execute("SELECT status, error FROM analysis_jobs WHERE id = 'j'").fetchone()
    assert status == "failed" and "restarted" in error
