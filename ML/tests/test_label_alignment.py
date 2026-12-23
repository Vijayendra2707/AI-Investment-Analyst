"""Targets: exact start/end dates, same-date benchmark, no forward fill."""

import numpy as np
import pandas as pd

from ML.src.feature_engineering import stock_features
from ML.src.target_generation import forward_targets, tercile_thresholds, to_classes

H = 20


def _targets(market):
    prices, bench = market["stock"], market["benchmark"]
    vol = stock_features(prices, bench, market["vix"])["vol_63"]
    return forward_targets(prices, bench, vol, H), vol


def test_target_uses_close_t_and_t_plus_h(market):
    targets, vol = _targets(market)
    prices, bench = market["stock"], market["benchmark"]

    t = market["dates"][400]
    end = market["dates"][400 + H]
    close = prices["Adj Close"]
    assert targets.loc[t, "target_end_date"] == end
    assert np.isclose(targets.loc[t, "fwd_return"], close[end] / close[t] - 1)
    assert np.isclose(targets.loc[t, "fwd_bench_return"], bench[end] / bench[t] - 1)
    expected = (targets.loc[t, "fwd_return"] - targets.loc[t, "fwd_bench_return"]) / (vol[t] * np.sqrt(H / 252))
    assert np.isclose(targets.loc[t, "target"], expected)


def test_missing_benchmark_date_is_not_filled(market):
    targets, _ = _targets(market)
    missing = market["dates"][300]  # removed from the benchmark in the fixture
    assert np.isnan(targets.loc[missing, "fwd_bench_return"]), "start date missing: no label"
    start_for_missing_end = market["dates"][300 - H]
    assert np.isnan(targets.loc[start_for_missing_end, "target"]), "end date missing: no label"


def test_last_h_rows_have_no_target(market):
    targets, _ = _targets(market)
    assert targets["target"].iloc[-H:].isna().all()
    assert targets["exec_return"].iloc[-(H + 1):].isna().all()


def test_exec_return_trades_next_open(market):
    targets, _ = _targets(market)
    opens = market["stock"]["Open"]
    i = 400
    expected = opens.iloc[i + 1 + H] / opens.iloc[i + 1] - 1
    assert np.isclose(targets["exec_return"].iloc[i], expected)


def test_class_thresholds_from_training_data_only():
    low, high = tercile_thresholds(pd.Series(np.arange(300, dtype=float)))
    classes = to_classes(pd.Series([-5.0, 150.0, 1000.0, np.nan]), (low, high))
    assert classes.tolist()[:3] == [0, 1, 2] and np.isnan(classes.iloc[3])
