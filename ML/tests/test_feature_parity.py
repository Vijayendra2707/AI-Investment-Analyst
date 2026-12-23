"""Prediction-time features must equal training-time features for the same date."""

import numpy as np
import pandas as pd

from ML.src.build_dataset import build_panel
from ML.src.feature_engineering import FEATURES, MODEL_FEATURES, add_cross_sectional_features
from ML.src.predict import latest_features


def test_prediction_features_match_training_features(synthetic_universe):
    training = build_panel(start="2016-01-01")
    last_date = training["date"].max()
    train_rows = training[training["date"] == last_date].set_index("ticker").sort_index()

    live = latest_features().set_index("ticker").sort_index()

    assert (live["date"] == last_date).all()
    columns = FEATURES + MODEL_FEATURES
    pd.testing.assert_frame_equal(live[columns], train_rows[columns], check_exact=False, rtol=1e-12)


def test_cross_sectional_features_use_same_date_only():
    rng = np.random.default_rng(0)
    rows = []
    for date in pd.bdate_range("2020-01-01", periods=3):
        for i in range(10):
            rows.append({"date": date, "market": "US", "ticker": f"T{i}", **{f: rng.normal() for f in FEATURES}})
    panel = pd.DataFrame(rows)
    ranked = add_cross_sectional_features(panel.copy())

    # Changing another date's values must not change this date's ranks.
    altered = panel.copy()
    altered.loc[altered["date"] == altered["date"].max(), FEATURES] *= 100
    reranked = add_cross_sectional_features(altered)
    first = panel["date"] == panel["date"].min()
    pd.testing.assert_frame_equal(ranked.loc[first, MODEL_FEATURES], reranked.loc[first, MODEL_FEATURES])
    assert ranked[MODEL_FEATURES].min().min() >= -0.5 and ranked[MODEL_FEATURES].max().max() <= 0.5
