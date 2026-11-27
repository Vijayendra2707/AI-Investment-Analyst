"""Every user-owned resource must be invisible to other users."""

import pytest


@pytest.fixture
def two_users(make_user):
    return make_user("Owner"), make_user("Intruder")


def test_reports_are_private(client, two_users):
    (owner, _), (intruder, _) = two_users
    created = client.post(
        "/reports",
        headers=owner,
        json={"title": "NVDA", "company_name": "NVIDIA", "ticker": "nvda", "query": "Analyze NVIDIA",
              "workflow": "investment", "payload": {"version": 1}},
    )
    assert created.status_code == 201
    report_id = created.json()["data"]["id"]

    assert client.get(f"/reports/{report_id}", headers=intruder).status_code == 404
    assert client.patch(f"/reports/{report_id}", headers=intruder, json={"title": "x"}).status_code == 404
    assert client.delete(f"/reports/{report_id}", headers=intruder).status_code == 404
    assert client.get("/reports", headers=intruder).json()["data"] == []
    assert client.get(f"/reports/{report_id}", headers=owner).status_code == 200


def test_portfolio_is_private(client, two_users):
    (owner, _), (intruder, _) = two_users
    holding = client.post(
        "/portfolio", headers=owner, json={"ticker": "NVDA", "quantity": 1, "average_cost": 1}
    ).json()["data"]

    assert client.patch(f"/portfolio/{holding['id']}", headers=intruder, json={"quantity": 9, "average_cost": 9}).status_code == 404
    assert client.delete(f"/portfolio/{holding['id']}", headers=intruder).status_code == 404


def test_watchlist_is_per_user(client, two_users):
    (owner, _), (intruder, _) = two_users
    client.post("/watchlist", headers=owner, json={"ticker": "NVDA"})
    assert client.get("/watchlist?quotes=false", headers=intruder).json()["data"] == []
    # Deleting from your own (empty) list doesn't touch the owner's.
    client.delete("/watchlist/NVDA", headers=intruder)
    assert len(client.get("/watchlist?quotes=false", headers=owner).json()["data"]) == 1


def test_chat_thread_must_belong_to_user(client, two_users):
    (owner, owner_user), (intruder, _) = two_users
    other_thread = f"{owner_user['id']}:abc"
    response = client.post("/chat", headers=intruder, json={"thread_id": other_thread, "query": "Analyze NVIDIA"})
    assert response.status_code == 403
    assert client.get(f"/conversation/{other_thread}", headers=intruder).status_code == 403


def test_jobs_and_conversations_are_private(client, two_users, monkeypatch):
    from services.job_service import job_service

    monkeypatch.setattr(job_service._executor, "submit", lambda *a, **k: None)  # don't run
    (owner, _), (intruder, _) = two_users
    job = client.post("/jobs", headers=owner, json={"query": "Analyze NVIDIA"}).json()["data"]

    assert client.get(f"/jobs/{job['id']}", headers=intruder).status_code == 404
    assert client.get(f"/jobs/{job['id']}/events", headers=intruder).status_code == 404
    assert client.post(f"/jobs/{job['id']}/cancel", headers=intruder).status_code == 404
    assert client.get(f"/conversations/{job['conversation_id']}", headers=intruder).status_code == 404
    assert client.delete(f"/conversations/{job['conversation_id']}", headers=intruder).status_code == 404
    assert client.get("/conversations", headers=intruder).json()["data"] == []


@pytest.mark.parametrize(
    "method,path",
    [
        ("get", "/reports"), ("get", "/watchlist"), ("get", "/portfolio"), ("get", "/screener"),
        ("get", "/conversations"), ("get", "/market/NVDA/snapshot"), ("get", "/market/search?q=nvidia"),
    ],
)
def test_endpoints_require_login(client, method, path):
    assert getattr(client, method)(path).status_code == 401
