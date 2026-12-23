"""Synthetic market data so ML tests run without network or downloaded files."""

import numpy as np
import pandas as pd
import pytest


def random_walk(dates: pd.DatetimeIndex, seed: int, start: float = 100.0, vol: float = 0.02) -> pd.Series:
    rng = np.random.default_rng(seed)
    return pd.Series(start * np.exp(np.cumsum(rng.normal(0.0003, vol, len(dates)))), index=dates)


def ohlcv(dates: pd.DatetimeIndex, seed: int) -> pd.DataFrame:
    close = random_walk(dates, seed)
    rng = np.random.default_rng(seed + 1000)
    frame = pd.DataFrame({
        "Open": close * (1 + rng.normal(0, 0.003, len(dates))),
        "High": close * 1.01,
        "Low": close * 0.99,
        "Close": close,
        "Adj Close": close,
        "Volume": rng.integers(1_000_000, 5_000_000, len(dates)).astype(float),
    }, index=dates)
    frame.index.name = "date"
    return frame


@pytest.fixture
def market():
    dates = pd.bdate_range("2016-01-01", "2019-12-31")
    bench_dates = dates.delete([5, 300, 301])  # benchmark misses a few sessions
    return {
        "dates": dates,
        "stock": ohlcv(dates, seed=1),
        "benchmark": random_walk(bench_dates, seed=2, vol=0.01),
        "vix": random_walk(dates, seed=3, start=18, vol=0.05),
    }


@pytest.fixture
def synthetic_universe(monkeypatch, market):
    """Patches universe and data loading with 6 synthetic stocks in one market."""
    import ML.src.build_dataset as build
    import ML.src.predict as predict

    stocks = {f"S{i}": ohlcv(market["dates"], seed=10 + i) for i in range(6)}
    series = {
        **stocks,
        "^BENCH": pd.DataFrame({"Adj Close": market["benchmark"]}),
        "^VIX": pd.DataFrame({"Adj Close": market["vix"]}),
    }
    entries = [{"ticker": t, "sector": "Tech", "market": "US"} for t in stocks]
    benchmarks = {"US": {"benchmark": "^BENCH", "volatility_index": "^VIX"}}

    def load(ticker, benchmark=False):
        return series.get(ticker)

    for module in (build, predict):
        monkeypatch.setattr(module, "universe_entries", lambda: entries)
        monkeypatch.setattr(module, "market_benchmarks", lambda: benchmarks)
    monkeypatch.setattr(build, "load_series", load)
    return stocks
