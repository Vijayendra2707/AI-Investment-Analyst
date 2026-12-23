"""
Point-in-time features.

Every feature for date t uses only data up to and including the close of t
(model_config.features.feature_information_cutoff = "prediction_date_close").
The same `stock_features` function is used for training and prediction, which
is what tests/test_feature_parity.py checks.
"""

import numpy as np
import pandas as pd

from ML.src.common import load_config

# Compact feature set (config target: 25)
STOCK_FEATURES = [
    "ret_5", "ret_21", "ret_63", "ret_126", "ret_252", "mom_12_1",
    "excess_21", "excess_63", "excess_126",
    "vol_21", "vol_63", "vol_ratio_21_63", "downside_vol_63",
    "beta_126", "corr_126",
    "dist_52w_high", "dist_52w_low", "price_sma50", "price_sma200", "sma50_sma200",
    "rsi_14", "max_drawdown_63",
    "volume_ratio_21_63", "log_dollar_volume_21",
]
MARKET_FEATURES = ["bench_ret_21", "bench_vol_21", "vix_level", "vix_change_21"]
RANK_FEATURES = ["rank_mom_12_1", "rank_ret_21", "rank_vol_63"]

FEATURES = STOCK_FEATURES + MARKET_FEATURES + RANK_FEATURES


def _rsi(close: pd.Series, window: int = 14) -> pd.Series:
    delta = close.diff()
    gain = delta.clip(lower=0).ewm(alpha=1 / window, adjust=False, min_periods=window).mean()
    loss = (-delta.clip(upper=0)).ewm(alpha=1 / window, adjust=False, min_periods=window).mean()
    rs = gain / loss.replace(0, np.nan)
    return 100 - 100 / (1 + rs)


def align_benchmark(stock_index: pd.DatetimeIndex, benchmark: pd.Series, max_fill_days: int) -> pd.Series:
    """Benchmark value known at each stock date. Only past values are used (forward fill, limited)."""
    combined = benchmark.reindex(benchmark.index.union(stock_index)).sort_index()
    return combined.ffill(limit=max_fill_days).reindex(stock_index)


def stock_features(prices: pd.DataFrame, benchmark: pd.Series, vol_index: pd.Series | None) -> pd.DataFrame:
    """
    prices: one stock's OHLCV (index: date). benchmark / vol_index: index level series.
    Returns one row per stock trading date with STOCK_FEATURES + MARKET_FEATURES.
    """
    max_fill = load_config("data_config")["quality_checks"]["max_feature_gap_fill_days"]
    close = prices["Adj Close"].astype(float)
    volume = prices["Volume"].astype(float)
    raw_close = prices["Close"].astype(float)

    ret = close.pct_change()
    bench = align_benchmark(close.index, benchmark.astype(float), max_fill)
    bench_ret = bench.pct_change()

    f = pd.DataFrame(index=close.index)
    for n in (5, 21, 63, 126, 252):
        f[f"ret_{n}"] = close / close.shift(n) - 1
    f["mom_12_1"] = close.shift(21) / close.shift(252) - 1
    for n in (21, 63, 126):
        f[f"excess_{n}"] = f[f"ret_{n}"] - (bench / bench.shift(n) - 1)

    f["vol_21"] = ret.rolling(21, min_periods=15).std() * np.sqrt(252)
    f["vol_63"] = ret.rolling(63, min_periods=45).std() * np.sqrt(252)
    f["vol_ratio_21_63"] = f["vol_21"] / f["vol_63"]
    f["downside_vol_63"] = ret.clip(upper=0).rolling(63, min_periods=45).std() * np.sqrt(252)

    cov = ret.rolling(126, min_periods=90).cov(bench_ret)
    f["beta_126"] = cov / bench_ret.rolling(126, min_periods=90).var()
    f["corr_126"] = ret.rolling(126, min_periods=90).corr(bench_ret)

    f["dist_52w_high"] = close / close.rolling(252, min_periods=200).max() - 1
    f["dist_52w_low"] = close / close.rolling(252, min_periods=200).min() - 1
    sma50 = close.rolling(50, min_periods=40).mean()
    sma200 = close.rolling(200, min_periods=160).mean()
    f["price_sma50"] = close / sma50 - 1
    f["price_sma200"] = close / sma200 - 1
    f["sma50_sma200"] = sma50 / sma200 - 1
    f["rsi_14"] = _rsi(close)
    f["max_drawdown_63"] = close / close.rolling(63, min_periods=45).max() - 1

    vol21 = volume.rolling(21, min_periods=15).mean()
    vol63 = volume.rolling(63, min_periods=45).mean()
    f["volume_ratio_21_63"] = np.log((vol21 + 1) / (vol63 + 1))
    f["log_dollar_volume_21"] = np.log1p((raw_close * volume).rolling(21, min_periods=15).mean())

    f["bench_ret_21"] = bench / bench.shift(21) - 1
    f["bench_vol_21"] = bench_ret.rolling(21, min_periods=15).std() * np.sqrt(252)
    if vol_index is not None:
        vix = align_benchmark(close.index, vol_index.astype(float), max_fill)
        f["vix_level"] = vix
        f["vix_change_21"] = vix / vix.shift(21) - 1
    else:
        f["vix_level"] = np.nan
        f["vix_change_21"] = np.nan

    return f.replace([np.inf, -np.inf], np.nan)


def add_rank_features(panel: pd.DataFrame) -> pd.DataFrame:
    """Cross-sectional percentile ranks within (date, market). Uses same-date data only."""
    grouped = panel.groupby(["date", "market"])
    panel["rank_mom_12_1"] = grouped["mom_12_1"].rank(pct=True)
    panel["rank_ret_21"] = grouped["ret_21"].rank(pct=True)
    panel["rank_vol_63"] = grouped["vol_63"].rank(pct=True)
    return panel


# ---------------------------------------------------------------------------
# Cross-sectional model inputs
#
# The ranking models compare stocks with each other on the same date, so each
# stock feature is converted to its percentile within (date, market), centred
# on 0 (range -0.5..0.5). This removes regime-level shifts (e.g. all stocks
# falling together) and outliers. Market-wide features are identical for every
# stock on a date and can't help ranking, so they're excluded.
# ---------------------------------------------------------------------------

MODEL_FEATURES = [f"cs_{name}" for name in STOCK_FEATURES]


def add_cross_sectional_features(panel: pd.DataFrame) -> pd.DataFrame:
    grouped = panel.groupby(["date", "market"])[STOCK_FEATURES]
    ranks = grouped.rank(pct=True) - 0.5
    ranks.columns = MODEL_FEATURES
    for column in MODEL_FEATURES:
        panel[column] = ranks[column]
    return panel
