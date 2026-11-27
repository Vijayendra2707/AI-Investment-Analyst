"""
Shared TTL cache backed by SQLite.

Survives restarts and is shared by every API process on the same host
(SQLite WAL mode). Values must be JSON-serializable.

`cached()` also serves stale data when the provider fails, so a quota or
network outage degrades to slightly old prices instead of errors.
"""

import json
import os
import random
import sqlite3
import time
from pathlib import Path
from typing import Any, Callable

from utils.logger import logger

CACHE_PATH = Path(
    os.getenv("CACHE_DB_PATH", Path(__file__).resolve().parent.parent / "data" / "cache.db")
)

_MISS = object()


class TTLCache:

    def __init__(self, path: Path = CACHE_PATH):
        self._path = path
        self._path.parent.mkdir(parents=True, exist_ok=True)
        with self._connect() as conn:
            conn.execute("PRAGMA journal_mode=WAL")
            conn.execute(
                """
                CREATE TABLE IF NOT EXISTS cache (
                    key TEXT PRIMARY KEY,
                    value TEXT NOT NULL,
                    expires_at REAL NOT NULL,
                    stale_until REAL NOT NULL
                )
                """
            )

    def _connect(self) -> sqlite3.Connection:
        return sqlite3.connect(self._path, timeout=5)

    def get(self, key: str, allow_stale: bool = False) -> Any:
        """Value, or _MISS. Stale entries are returned only when allow_stale is set."""
        try:
            with self._connect() as conn:
                row = conn.execute(
                    "SELECT value, expires_at, stale_until FROM cache WHERE key = ?", (key,)
                ).fetchone()
        except sqlite3.Error as exc:
            logger.warning("Cache read failed | %s", exc)
            return _MISS

        if row is None:
            return _MISS

        value, expires_at, stale_until = row
        now = time.time()

        if now < expires_at or (allow_stale and now < stale_until):
            return json.loads(value)

        return _MISS

    def set(self, key: str, value: Any, ttl: float, stale_ttl: float = 0) -> None:
        now = time.time()
        try:
            with self._connect() as conn:
                conn.execute(
                    "INSERT OR REPLACE INTO cache (key, value, expires_at, stale_until) VALUES (?, ?, ?, ?)",
                    (key, json.dumps(value, separators=(",", ":")), now + ttl, now + ttl + stale_ttl),
                )
                # Occasionally drop fully expired rows.
                if random.random() < 0.02:
                    conn.execute("DELETE FROM cache WHERE stale_until < ?", (now,))
        except (sqlite3.Error, TypeError, ValueError) as exc:
            logger.warning("Cache write failed | Key=%s | %s", key, exc)

    def delete(self, key: str) -> None:
        try:
            with self._connect() as conn:
                conn.execute("DELETE FROM cache WHERE key = ?", (key,))
        except sqlite3.Error:
            pass

    def cached(
        self,
        key: str,
        loader: Callable[[], Any],
        ttl: float,
        stale_ttl: float = 0,
    ) -> Any:
        """
        Fresh value from cache, else from `loader`. If `loader` raises and a
        stale copy (within stale_ttl) exists, the stale copy is returned.
        """
        value = self.get(key)
        if value is not _MISS:
            return value

        try:
            value = loader()
        except Exception:
            stale = self.get(key, allow_stale=True) if stale_ttl else _MISS
            if stale is not _MISS:
                logger.info("Serving stale cache | Key=%s", key)
                return stale
            raise

        self.set(key, value, ttl, stale_ttl)
        return value


cache = TTLCache()
MISS = _MISS
