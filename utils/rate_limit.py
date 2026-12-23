"""
In-memory sliding-window rate limiter.

Per API process only: with several workers or hosts, each keeps its own
counts. Move to Redis when the app runs on more than one process.
"""

import math
import threading
import time
from collections import deque

from fastapi import HTTPException, Request


class RateLimiter:

    def __init__(self, limit: int, window_seconds: int, name: str):
        self.limit = limit
        self.window = window_seconds
        self.name = name
        self._hits: dict[str, deque] = {}
        self._lock = threading.Lock()

    def check(self, key: str) -> None:
        """Record a hit for `key`; raise 429 if the limit is exceeded."""

        if self.limit <= 0:
            return

        now = time.monotonic()

        with self._lock:
            hits = self._hits.setdefault(key, deque())

            while hits and now - hits[0] >= self.window:
                hits.popleft()

            if len(hits) >= self.limit:
                retry_after = max(1, math.ceil(self.window - (now - hits[0])))
                raise HTTPException(
                    status_code=429,
                    detail=f"Too many {self.name} requests. Try again in {_human(retry_after)}.",
                    headers={"Retry-After": str(retry_after)},
                )

            hits.append(now)

            # Drop idle keys so memory stays bounded.
            if len(self._hits) > 10_000:
                self._hits = {k: v for k, v in self._hits.items() if v and now - v[-1] < self.window}

    def reset(self) -> None:
        with self._lock:
            self._hits.clear()


def client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def _human(seconds: int) -> str:
    if seconds < 60:
        return f"{seconds} seconds"
    minutes = math.ceil(seconds / 60)
    return f"{minutes} minute{'s' if minutes != 1 else ''}"
