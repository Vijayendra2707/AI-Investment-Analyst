"""
Stock screener over the ML research universe (ML/configs/universe.json).

Price-based metrics come from one batched Yahoo Finance download; valuation
fields (name, market cap, P/E) from per-ticker Yahoo info calls. Results are
cached in memory because the first build takes ~20 seconds.
"""

import json
import math
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path

import yfinance as yf

from utils.cache import cache
from utils.logger import logger

UNIVERSE_PATH = Path(__file__).resolve().parent.parent / "ML" / "configs" / "universe.json"
CACHE_TTL_SECONDS = 60 * 60

_lock = threading.Lock()
_CACHE_KEY = "screener:v1"


def _num(value):
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    return number if math.isfinite(number) else None


def load_universe() -> dict:
    with open(UNIVERSE_PATH, encoding="utf-8") as f:
        return json.load(f)


def _return(series, days: int):
    """Simple return over the last `days` trading sessions."""
    if len(series) <= days:
        return None
    start = series.iloc[-days - 1]
    end = series.iloc[-1]
    return _num((end / start - 1) * 100) if start else None


def _price_metrics(close) -> dict:
    series = close.dropna()
    if series.empty:
        return {}

    returns = series.pct_change().dropna()
    recent = returns.tail(63)
    high = series.max()
    last = series.iloc[-1]

    return {
        "price": _num(last),
        "price_date": series.index[-1].date().isoformat(),
        "return_1m": _return(series, 21),
        "return_3m": _return(series, 63),
        "return_1y": _num((last / series.iloc[0] - 1) * 100) if len(series) > 200 else None,
        "volatility_3m": _num(recent.std() * math.sqrt(252) * 100) if len(recent) >= 20 else None,
        "from_52w_high": _num((last / high - 1) * 100) if high else None,
    }


def _info(ticker: str) -> dict:
    try:
        info = yf.Ticker(ticker).info or {}
    except Exception:
        return {}
    return {
        "name": info.get("shortName") or info.get("longName"),
        "currency": info.get("currency"),
        "industry": info.get("industry"),
        "market_cap": _num(info.get("marketCap")),
        "pe_ratio": _num(info.get("trailingPE")),
    }


def _build() -> dict:
    universe = load_universe()
    entries = [
        {"ticker": s["ticker"], "sector": s.get("sector"), "market": market}
        for market, stocks in universe["stocks"].items()
        for s in stocks
    ]
    tickers = [e["ticker"] for e in entries]

    started = time.time()
    frame = yf.download(tickers, period="1y", interval="1d", auto_adjust=True, progress=False, threads=True)
    closes = frame["Close"] if "Close" in frame else None

    with ThreadPoolExecutor(max_workers=16) as pool:
        infos = dict(zip(tickers, pool.map(_info, tickers)))

    rows = []
    for entry in entries:
        ticker = entry["ticker"]
        metrics = _price_metrics(closes[ticker]) if closes is not None and ticker in closes else {}
        rows.append({
            **entry,
            "currency": universe["markets"].get(entry["market"], {}).get("currency"),
            **infos.get(ticker, {}),
            **metrics,
        })

    logger.info("Screener built | Rows=%s | Seconds=%.1f", len(rows), time.time() - started)

    return {
        "rows": rows,
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "source": "Yahoo Finance",
        "universe": {
            "version": universe.get("universe_version"),
            "description": universe.get("description"),
            "markets": list(universe["stocks"].keys()),
            "survivorship_bias_warning": universe.get("selection_policy", {}).get("survivorship_bias_warning"),
        },
    }


def get_screener(force: bool = False) -> dict:
    """Shared cache (survives restarts); one build at a time per process."""

    with _lock:
        if force:
            cache.delete(_CACHE_KEY)
        # Serve yesterday's data if a rebuild fails.
        return cache.cached(_CACHE_KEY, _build, ttl=CACHE_TTL_SECONDS, stale_ttl=24 * 60 * 60)
