"""Shared paths, configuration and small helpers for the ML pipeline."""

import json
import logging
from datetime import datetime, timezone
from pathlib import Path

ML_ROOT = Path(__file__).resolve().parent.parent
REPO_ROOT = ML_ROOT.parent
CONFIG_DIR = ML_ROOT / "configs"

RAW_DIR = ML_ROOT / "data" / "raw"
BENCHMARK_DIR = ML_ROOT / "data" / "benchmarks"
PROCESSED_DIR = ML_ROOT / "data" / "processed"
MANIFEST_DIR = ML_ROOT / "data" / "manifests"
ARTIFACT_DIR = ML_ROOT / "artifacts" / "v1"
REPORT_DIR = ML_ROOT / "reports" / "v1"

HORIZON = 20  # legacy single-horizon default

# Prediction horizons in trading days. Short term: 1-6 months; long term: 12 months.
HORIZONS = {"1M": 21, "3M": 63, "6M": 126, "12M": 252}
HORIZON_GROUPS = {"short_term": ["1M", "3M", "6M"], "long_term": ["12M"]}
SEED = 42

logger = logging.getLogger("alphaflow.ml")
if not logger.handlers:
    handler = logging.StreamHandler()
    handler.setFormatter(logging.Formatter("%(asctime)s | %(levelname)s | ml | %(message)s"))
    logger.addHandler(handler)
    logger.setLevel(logging.INFO)


def load_config(name: str) -> dict:
    with open(CONFIG_DIR / f"{name}.json", encoding="utf-8") as f:
        return json.load(f)


def universe_entries() -> list[dict]:
    """[{ticker, sector, market}] from universe.json."""
    universe = load_config("universe")
    return [
        {"ticker": s["ticker"], "sector": s.get("sector"), "market": market}
        for market, stocks in universe["stocks"].items()
        for s in stocks
    ]


def market_benchmarks() -> dict[str, dict]:
    """{market: {"benchmark": ..., "volatility_index": ...}}"""
    return load_config("universe")["markets"]


def utc_now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def write_json(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=2, default=str)


def safe_name(ticker: str) -> str:
    """File-system safe name for tickers like ^GSPC or BRK-B."""
    return ticker.replace("^", "IDX_").replace("/", "_")
