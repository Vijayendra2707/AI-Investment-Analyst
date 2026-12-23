"""
Builds the modelling panel: one row per (date, ticker) with point-in-time
features and forward targets for every horizon in common.HORIZONS.

Usage: python -m ML.src.build_dataset
Output: ML/data/processed/panel.csv.gz
"""

import pandas as pd

from ML.src.common import HORIZONS, PROCESSED_DIR, logger, market_benchmarks, universe_entries
from ML.src.data_collection import load_series
from ML.src.feature_engineering import (
    FEATURES,
    MODEL_FEATURES,
    add_cross_sectional_features,
    add_rank_features,
    stock_features,
)
from ML.src.target_generation import forward_targets

WARMUP_START = "2011-01-01"  # features need ~1 year of history (data starts 2010)
TARGET_COLUMNS = ["target_end_date", "fwd_return", "fwd_bench_return", "fwd_excess_return", "exec_return", "target"]


def target_column(name: str, horizon_key: str) -> str:
    return f"{name}_{horizon_key}"


def ticker_frame(entry: dict, benchmarks: dict, horizons: dict | None = None) -> pd.DataFrame | None:
    prices = load_series(entry["ticker"])
    if prices is None or len(prices) < 300:
        return None
    market = benchmarks[entry["market"]]
    bench = load_series(market["benchmark"], benchmark=True)
    vix = load_series(market["volatility_index"], benchmark=True)

    frame = stock_features(prices, bench["Adj Close"], vix["Adj Close"] if vix is not None else None)
    for key, horizon in (horizons or HORIZONS).items():
        targets = forward_targets(prices, bench["Adj Close"], frame["vol_63"], horizon)
        targets.columns = [target_column(c, key) for c in targets.columns]
        frame = frame.join(targets)
    frame["ticker"] = entry["ticker"]
    frame["market"] = entry["market"]
    frame["sector"] = entry["sector"]
    return frame.reset_index()


def build_panel(start: str = WARMUP_START, horizons: dict | None = None) -> pd.DataFrame:
    benchmarks = market_benchmarks()
    frames = [f for e in universe_entries() if (f := ticker_frame(e, benchmarks, horizons)) is not None]
    panel = pd.concat(frames, ignore_index=True)
    panel = panel[panel["date"] >= pd.Timestamp(start)]
    # Rows need the long-lookback features to be usable.
    panel = panel.dropna(subset=["ret_252", "vol_63"]).reset_index(drop=True)
    panel = add_rank_features(panel)
    panel = add_cross_sectional_features(panel)
    return panel


def main():
    panel = build_panel()
    PROCESSED_DIR.mkdir(parents=True, exist_ok=True)
    path = PROCESSED_DIR / "panel.csv.gz"
    panel.to_csv(path, index=False, compression="gzip")
    labelled = {k: int(panel[target_column("target", k)].notna().sum()) for k in HORIZONS}
    logger.info("Panel: %s rows, %s tickers, %s raw / %s model features, labelled %s -> %s",
                len(panel), panel["ticker"].nunique(), len(FEATURES), len(MODEL_FEATURES), labelled, path.name)


def load_panel() -> pd.DataFrame:
    path = PROCESSED_DIR / "panel.csv.gz"
    date_columns = ["date"] + [target_column("target_end_date", k) for k in HORIZONS]
    return pd.read_csv(path, parse_dates=date_columns)


def horizon_view(panel: pd.DataFrame, horizon_key: str) -> pd.DataFrame:
    """Panel with one horizon's target columns under their generic names."""
    renamed = {target_column(c, horizon_key): c for c in TARGET_COLUMNS}
    base = [c for c in panel.columns if not any(c.endswith(f"_{k}") for k in HORIZONS) or c in renamed]
    return panel[base].rename(columns=renamed)


if __name__ == "__main__":
    main()
