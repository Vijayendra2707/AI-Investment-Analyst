"""
Forward targets for horizon h trading days (model_config.targets).

- Stock return: Adj Close at t+h (stock's own trading calendar) / Adj Close at t - 1.
- Benchmark return over the SAME start and end dates. If the benchmark has no
  print on either date, the target is missing; targets are never forward-filled.
- Primary target: volatility-adjusted excess return =
  (stock return - benchmark return) / (vol_63 * sqrt(h / 252)),
  where vol_63 is the past-only feature, so scaling adds no look-ahead.
"""

import numpy as np
import pandas as pd


def forward_targets(prices: pd.DataFrame, benchmark: pd.Series, vol_63: pd.Series, horizon: int) -> pd.DataFrame:
    close = prices["Adj Close"].astype(float)
    dates = close.index.to_series()

    end_date = dates.shift(-horizon)
    stock_ret = close.shift(-horizon) / close - 1

    bench = benchmark.astype(float)
    bench_start = bench.reindex(close.index)
    bench_end = bench.reindex(end_date.values)
    bench_end.index = close.index
    bench_ret = bench_end / bench_start - 1

    excess = stock_ret - bench_ret
    scale = vol_63 * np.sqrt(horizon / 252)
    vol_adjusted = excess / scale.where(scale > 0)

    # Executable version for backtests: signal at close t, trade at the next
    # session's open, exit at the open h sessions later (model_config.backtest).
    exec_return = prices["Open"].astype(float).shift(-(horizon + 1)) / prices["Open"].astype(float).shift(-1) - 1

    return pd.DataFrame({
        "target_end_date": end_date,
        "fwd_return": stock_ret,
        "fwd_bench_return": bench_ret,
        "fwd_excess_return": excess,
        "exec_return": exec_return,
        "target": vol_adjusted,
    }, index=close.index).replace([np.inf, -np.inf], np.nan)


def tercile_thresholds(train_targets: pd.Series) -> tuple[float, float]:
    """DOWN / NEUTRAL / UP cut points, estimated on training data only."""
    clean = train_targets.dropna()
    return float(clean.quantile(1 / 3)), float(clean.quantile(2 / 3))


def to_classes(targets: pd.Series, thresholds: tuple[float, float]) -> pd.Series:
    low, high = thresholds
    classes = pd.Series(np.where(targets <= low, 0, np.where(targets >= high, 2, 1)), index=targets.index)
    return classes.where(targets.notna())
