"""Features at date t must not change when data after t changes or is removed."""

import numpy as np
import pandas as pd

from ML.src.feature_engineering import MARKET_FEATURES, STOCK_FEATURES, stock_features


def test_features_use_only_past_data(market):
    full = stock_features(market["stock"], market["benchmark"], market["vix"])
    cutoff = market["dates"][600]

    truncated = stock_features(
        market["stock"].loc[:cutoff], market["benchmark"].loc[:cutoff], market["vix"].loc[:cutoff]
    )
    columns = STOCK_FEATURES + MARKET_FEATURES
    pd.testing.assert_frame_equal(truncated[columns], full.loc[:cutoff, columns], check_freq=False)


def test_future_shock_does_not_move_past_features(market):
    shocked = market["stock"].copy()
    later = market["dates"][700:]
    shocked.loc[later, ["Open", "High", "Low", "Close", "Adj Close"]] *= 3.0
    shocked.loc[later, "Volume"] *= 10

    base = stock_features(market["stock"], market["benchmark"], market["vix"])
    moved = stock_features(shocked, market["benchmark"], market["vix"])
    before = market["dates"][:700]
    assert np.allclose(base.loc[before].fillna(0), moved.loc[before].fillna(0))
