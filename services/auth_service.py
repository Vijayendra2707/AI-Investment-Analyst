"""
User authentication service.

Uses only the Python standard library:
- PBKDF2-SHA256 for password hashing
- HMAC-SHA256 signed tokens (JWT-compatible HS256 format)
- SQLite for user storage
"""

import base64
import hashlib
import hmac
import json
import os
import secrets
import sqlite3
import threading
import time
import uuid
from pathlib import Path

from utils.logger import logger

PBKDF2_ITERATIONS = 310_000
TOKEN_TTL_SECONDS = 60 * 60 * 24 * 7  # 7 days

DB_PATH = Path(
    os.getenv("AUTH_DB_PATH", Path(__file__).resolve().parent.parent / "data" / "users.db")
)


def _load_secret() -> bytes:
    secret = os.getenv("AUTH_SECRET_KEY")

    if not secret:
        try:
            from dotenv import dotenv_values

            secret = dotenv_values(".env").get("AUTH_SECRET_KEY")
        except ImportError:
            secret = None

    if not secret:
        logger.warning(
            "AUTH_SECRET_KEY not set; using a random key. "
            "All sessions will be invalidated on server restart."
        )
        secret = secrets.token_urlsafe(48)

    return secret.encode()


class AuthError(Exception):
    def __init__(self, message: str, status_code: int = 400):
        super().__init__(message)
        self.message = message
        self.status_code = status_code


def _b64encode(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def _b64decode(data: str) -> bytes:
    return base64.urlsafe_b64decode(data + "=" * (-len(data) % 4))


class AuthService:

    def __init__(self, db_path: Path = DB_PATH):
        self._db_path = db_path
        self._secret = _load_secret()
        self._lock = threading.Lock()
        self._init_db()

    # ----------------------------------
    # Database
    # ----------------------------------

    def _connect(self) -> sqlite3.Connection:
        conn = sqlite3.connect(self._db_path)
        conn.row_factory = sqlite3.Row
        return conn

    def _init_db(self):
        self._db_path.parent.mkdir(parents=True, exist_ok=True)

        with self._connect() as conn:
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS users (
                    id TEXT PRIMARY KEY,
                    name TEXT NOT NULL,
                    email TEXT NOT NULL UNIQUE,
                    password_hash TEXT NOT NULL,
                    created_at INTEGER NOT NULL
                )
                """
            )

    # ----------------------------------
    # Passwords
    # ----------------------------------

    @staticmethod
    def _hash_password(password: str) -> str:
        salt = secrets.token_bytes(16)
        digest = hashlib.pbkdf2_hmac(
            "sha256", password.encode(), salt, PBKDF2_ITERATIONS
        )
        return f"pbkdf2_sha256${PBKDF2_ITERATIONS}${_b64encode(salt)}${_b64encode(digest)}"

    @staticmethod
    def _verify_password(password: str, stored: str) -> bool:
        try:
            _, iterations, salt, digest = stored.split("$")
            candidate = hashlib.pbkdf2_hmac(
                "sha256", password.encode(), _b64decode(salt), int(iterations)
            )
            return hmac.compare_digest(candidate, _b64decode(digest))
        except (ValueError, TypeError):
            return False

    # ----------------------------------
    # Tokens
    # ----------------------------------

    def create_token(self, user_id: str) -> str:
        header = {"alg": "HS256", "typ": "JWT"}
        now = int(time.time())
        payload = {"sub": user_id, "iat": now, "exp": now + TOKEN_TTL_SECONDS}

        signing_input = (
            _b64encode(json.dumps(header, separators=(",", ":")).encode())
            + "."
            + _b64encode(json.dumps(payload, separators=(",", ":")).encode())
        )
        signature = hmac.new(
            self._secret, signing_input.encode(), hashlib.sha256
        ).digest()

        return f"{signing_input}.{_b64encode(signature)}"

    def verify_token(self, token: str) -> str:
        try:
            header_b64, payload_b64, signature_b64 = token.split(".")
            expected = hmac.new(
                self._secret,
                f"{header_b64}.{payload_b64}".encode(),
                hashlib.sha256,
            ).digest()

            if not hmac.compare_digest(expected, _b64decode(signature_b64)):
                raise AuthError("Invalid token", 401)

            payload = json.loads(_b64decode(payload_b64))
        except AuthError:
            raise
        except Exception:
            raise AuthError("Invalid token", 401)

        if payload.get("exp", 0) < time.time():
            raise AuthError("Token expired", 401)

        return payload["sub"]

    # ----------------------------------
    # Users
    # ----------------------------------

    @staticmethod
    def _public_user(row: sqlite3.Row) -> dict:
        return {"id": row["id"], "name": row["name"], "email": row["email"]}

    def signup(self, name: str, email: str, password: str) -> dict:
        email = email.strip().lower()
        name = name.strip()

        with self._lock, self._connect() as conn:
            exists = conn.execute(
                "SELECT 1 FROM users WHERE email = ?", (email,)
            ).fetchone()

            if exists:
                raise AuthError("An account with this email already exists", 409)

            user_id = uuid.uuid4().hex
            conn.execute(
                "INSERT INTO users (id, name, email, password_hash, created_at) "
                "VALUES (?, ?, ?, ?, ?)",
                (user_id, name, email, self._hash_password(password), int(time.time())),
            )

        logger.info("User signed up | UserId=%s", user_id)

        return {"id": user_id, "name": name, "email": email}

    def login(self, email: str, password: str) -> dict:
        email = email.strip().lower()

        with self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM users WHERE email = ?", (email,)
            ).fetchone()

        if not row or not self._verify_password(password, row["password_hash"]):
            raise AuthError("Invalid email or password", 401)

        logger.info("User logged in | UserId=%s", row["id"])

        return self._public_user(row)

    def get_user(self, user_id: str) -> dict | None:
        with self._connect() as conn:
            row = conn.execute(
                "SELECT * FROM users WHERE id = ?", (user_id,)
            ).fetchone()

        return self._public_user(row) if row else None


auth_service = AuthService()
