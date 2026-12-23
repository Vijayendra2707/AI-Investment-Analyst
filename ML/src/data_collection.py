"""
Download daily OHLCV for the universe, benchmarks and volatility indices.

Usage: python -m ML.src.data_collection [--start 2010-01-01]

Files: ML/data/raw/<ticker>.csv.gz, ML/data/benchmarks/<index>.csv.gz,
and a manifest in ML/data/manifests/ recording what was retrieved and when.
"""

import argparse
import time

import pandas as pd
import yfinance as yf

from ML.src.common import (
    BENCHMARK_DIR,
    MANIFEST_DIR,
    RAW_DIR,
    load_config,
    logger,
    market_benchmarks,
    safe_name,
    universe_entries,
    utc_now,
    write_json,
)

PRICE_FIELDS = ["Open", "High", "Low", "Close", "Adj Close", "Volume"]


def _download(tickers: list[str], start: str, attempts: int) -> pd.DataFrame:
    for attempt in range(1, attempts + 1):
        try:
            frame = yf.download(
                tickers,
                start=start,
                interval="1d",
                auto_adjust=False,
                actions=True,
                repair=False,
                threads=True,
                progress=False,
                group_by="ticker",
            )
            if frame is not None and not frame.empty:
                return frame
        except Exception as exc:  # network / provider errors
            logger.warning("Download attempt %s failed: %s", attempt, exc)
        time.sleep(2 * attempt)
    raise RuntimeError("Download failed after retries")


def _split(frame: pd.DataFrame, ticker: str) -> pd.DataFrame | None:
    if isinstance(frame.columns, pd.MultiIndex):
        if ticker not in frame.columns.get_level_values(0):
            return None
        data = frame[ticker].copy()
    else:
        data = frame.copy()
    data = data.dropna(subset=["Close"])
    if data.empty:
        return None
    data.index = pd.to_datetime(data.index).tz_localize(None).normalize()
    data.index.name = "date"
    keep = [c for c in PRICE_FIELDS + ["Dividends", "Stock Splits"] if c in data.columns]
    return data[keep].sort_index()


def collect(start: str | None = None) -> dict:
    config = load_config("data_config")
    start = start or config["date_range"]["start"]
    attempts = config["download"].get("retry_attempts", 3)

    entries = universe_entries()
    stocks = [e["ticker"] for e in entries]
    indices = sorted({v for m in market_benchmarks().values() for v in (m["benchmark"], m["volatility_index"])})

    RAW_DIR.mkdir(parents=True, exist_ok=True)
    BENCHMARK_DIR.mkdir(parents=True, exist_ok=True)

    manifest = {"retrieved_at": utc_now(), "provider": "yfinance", "start": start, "files": {}, "missing": []}

    for group, directory in ((stocks, RAW_DIR), (indices, BENCHMARK_DIR)):
        logger.info("Downloading %s symbols", len(group))
        frame = _download(group, start, attempts)
        for ticker in group:
            data = _split(frame, ticker)
            if data is None:
                manifest["missing"].append(ticker)
                logger.warning("No data for %s", ticker)
                continue
            path = directory / f"{safe_name(ticker)}.csv.gz"
            data.to_csv(path, compression="gzip")
            manifest["files"][ticker] = {
                "path": str(path.relative_to(directory.parent.parent.parent)),
                "rows": int(len(data)),
                "first_date": data.index[0].date().isoformat(),
                "last_date": data.index[-1].date().isoformat(),
            }

    write_json(MANIFEST_DIR / "data_manifest.json", manifest)
    logger.info("Saved %s series; missing: %s", len(manifest["files"]), manifest["missing"] or "none")
    return manifest


def load_series(ticker: str, benchmark: bool = False) -> pd.DataFrame | None:
    directory = BENCHMARK_DIR if benchmark else RAW_DIR
    path = directory / f"{safe_name(ticker)}.csv.gz"
    if not path.exists():
        return None
    return pd.read_csv(path, index_col="date", parse_dates=["date"]).sort_index()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--start", default=None)
    args = parser.parse_args()
    collect(args.start)
