import base64
import json
import time

import pytest

from services.auth_service import AuthError, auth_service
from utils.rate_limit import RateLimiter


def test_signup_login_me(client, make_user):
    headers, user = make_user("Ada Lovelace")

    me = client.get("/auth/me", headers=headers)
    assert me.status_code == 200
    assert me.json()["data"]["name"] == "Ada Lovelace"

    login = client.post("/auth/login", json={"email": user["email"].upper(), "password": user["password"]})
    assert login.status_code == 200, "email is case-insensitive"
    assert login.json()["data"]["token"]


def test_duplicate_signup_rejected(client, make_user):
    _, user = make_user()
    response = client.post("/auth/signup", json={"name": "X", "email": user["email"], "password": "another-pass-1"})
    assert response.status_code == 409


@pytest.mark.parametrize(
    "payload",
    [
        {"name": "A", "email": "not-an-email", "password": "long-enough-1"},
        {"name": "A", "email": "a@b.co", "password": "short"},
        {"name": "", "email": "a@b.co", "password": "long-enough-1"},
    ],
)
def test_signup_validation(client, payload):
    assert client.post("/auth/signup", json=payload).status_code == 422


def test_wrong_password(client, make_user):
    _, user = make_user()
    response = client.post("/auth/login", json={"email": user["email"], "password": "wrong-password"})
    assert response.status_code == 401
    assert response.json()["error"]["message"] == "Invalid email or password"


def test_password_is_hashed(make_user):
    _, user = make_user()
    with auth_service._connect() as conn:
        stored = conn.execute("SELECT password_hash FROM users WHERE id = ?", (user["id"],)).fetchone()[0]
    assert user["password"] not in stored
    assert stored.startswith("pbkdf2_sha256$")


@pytest.mark.parametrize("header", [None, "Bearer", "Basic abc", "Bearer not.a.token"])
def test_protected_route_requires_valid_token(client, header):
    headers = {"Authorization": header} if header else {}
    assert client.get("/auth/me", headers=headers).status_code == 401


def test_tampered_token_rejected(client, make_user):
    headers, _ = make_user()
    token = headers["Authorization"].split()[1]
    header, payload, signature = token.split(".")
    claims = json.loads(base64.urlsafe_b64decode(payload + "=="))
    claims["sub"] = "someone-else"
    forged = base64.urlsafe_b64encode(json.dumps(claims).encode()).rstrip(b"=").decode()
    response = client.get("/auth/me", headers={"Authorization": f"Bearer {header}.{forged}.{signature}"})
    assert response.status_code == 401


def test_expired_token_rejected(make_user, monkeypatch):
    _, user = make_user()
    token = auth_service.create_token(user["id"])
    monkeypatch.setattr(time, "time", lambda: 10**12)
    with pytest.raises(AuthError, match="expired"):
        auth_service.verify_token(token)


def test_rate_limiter_blocks_after_limit():
    limiter = RateLimiter(limit=3, window_seconds=60, name="test")
    for _ in range(3):
        limiter.check("key")
    with pytest.raises(Exception) as excinfo:
        limiter.check("key")
    assert excinfo.value.status_code == 429
    assert int(excinfo.value.headers["Retry-After"]) > 0
    limiter.check("other-key")  # separate bucket


def test_login_rate_limit_applies(client, make_user, monkeypatch):
    from api.routers import auth

    _, user = make_user()
    monkeypatch.setattr(auth, "login_account_limiter", RateLimiter(2, 60, "login"))
    codes = [
        client.post("/auth/login", json={"email": user["email"], "password": "nope-nope"}).status_code
        for _ in range(3)
    ]
    assert codes == [401, 401, 429]
