import logging
import re
from logging.handlers import RotatingFileHandler

from config.settings import settings

# Query-string secrets (FMP puts the API key in request URLs) and bearer tokens.
_SECRET_PATTERNS = [
    re.compile(r"((?:api_?key|token|secret|password)=)[^&\s'\"]+", re.IGNORECASE),
    re.compile(r"(Bearer\s+)[A-Za-z0-9._\-]+", re.IGNORECASE),
]


def redact(text: str) -> str:
    for pattern in _SECRET_PATTERNS:
        text = pattern.sub(lambda m: f"{m.group(1)}<redacted>", text)
    return text


class RedactingFormatter(logging.Formatter):
    """Masks secrets in messages and tracebacks before they reach any handler."""

    def format(self, record: logging.LogRecord) -> str:
        return redact(super().format(record))


logger = logging.getLogger("investment_analyst")
logger.setLevel(logging.INFO)
logger.propagate = False

formatter = RedactingFormatter(
    "%(asctime)s | %(levelname)s | %(name)s | %(message)s"
)

if not logger.handlers:
    # Console
    console_handler = logging.StreamHandler()
    console_handler.setFormatter(formatter)
    logger.addHandler(console_handler)

    # File, rotated so it can't grow without bound
    file_handler = RotatingFileHandler(
        settings.LOG_FILE,
        maxBytes=settings.LOG_MAX_BYTES,
        backupCount=settings.LOG_BACKUP_COUNT,
        encoding="utf-8",
    )
    file_handler.setFormatter(formatter)
    logger.addHandler(file_handler)
