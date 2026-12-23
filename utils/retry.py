"""
Retry wrapper for LLM chain calls (Groq).

- 429 rate limits: wait for the server's Retry-After (or the wait time in the
  error message), capped, then retry.
- 5xx, timeouts, connection errors: exponential backoff.
- tool_use_failed (gpt-oss occasionally emits an invalid tool call): retry once.
"""

import re
from time import sleep

from groq import (
    APIConnectionError,
    APITimeoutError,
    BadRequestError,
    InternalServerError,
    RateLimitError,
)

from utils.logger import logger

MAX_ATTEMPTS = 4
MAX_RATE_LIMIT_WAIT_SECONDS = 20
BACKOFF_SECONDS = [1, 2, 4]

_WAIT_IN_MESSAGE = re.compile(r"try again in ([\d.]+)\s*(ms|s)", re.IGNORECASE)


def _rate_limit_wait(exc: RateLimitError) -> float | None:
    """Seconds Groq asks us to wait, or None if unknown."""

    headers = getattr(getattr(exc, "response", None), "headers", None) or {}
    retry_after = headers.get("retry-after")
    if retry_after:
        try:
            return float(retry_after)
        except ValueError:
            pass

    match = _WAIT_IN_MESSAGE.search(str(exc))
    if match:
        value = float(match.group(1))
        return value / 1000 if match.group(2).lower() == "ms" else value

    return None


def invoke_with_retry(chain, data):

    for attempt in range(1, MAX_ATTEMPTS + 1):

        try:
            return chain.invoke(data)

        except RateLimitError as exc:
            wait = _rate_limit_wait(exc)
            # Daily limits ask for minutes or hours: waiting won't help.
            if attempt == MAX_ATTEMPTS or (wait is not None and wait > MAX_RATE_LIMIT_WAIT_SECONDS):
                raise
            wait = min(wait if wait is not None else BACKOFF_SECONDS[min(attempt - 1, 2)] * 2, MAX_RATE_LIMIT_WAIT_SECONDS)
            logger.info("LLM rate limited; retrying in %.1fs (attempt %s)", wait, attempt)
            sleep(wait + 0.25)

        except (InternalServerError, APITimeoutError, APIConnectionError):
            if attempt == MAX_ATTEMPTS:
                raise
            sleep(BACKOFF_SECONDS[min(attempt - 1, 2)])

        except BadRequestError as exc:
            if "tool_use_failed" not in str(exc) or attempt >= 2:
                raise
            logger.info("LLM returned an invalid tool call; retrying once")
