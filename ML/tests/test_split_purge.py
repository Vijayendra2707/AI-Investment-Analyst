"""Walk-forward splits: chronological, purged for any horizon, holdout untouched."""

import pandas as pd
import pytest

from ML.src.dataset_splitting import final_split, walk_forward_folds

CONFIG = {"data_splits": {
    "train_start": "2011-01-01",
    "final_holdout_year": 2025,
    "proposed_test_years": [2022, 2023, 2024],
}}


def make_panel(horizon: int) -> pd.DataFrame:
    dates = pd.bdate_range("2011-01-03", "2026-11-30")
    ends = list(dates[horizon:]) + [pd.NaT] * horizon
    frames = [pd.DataFrame({"date": dates, "target_end_date": ends, "ticker": t}) for t in ("A", "B")]
    return pd.concat(frames, ignore_index=True)


@pytest.mark.parametrize("horizon", [21, 63, 126, 252])
def test_folds_are_purged_and_ordered(horizon):
    panel = make_panel(horizon)
    folds = walk_forward_folds(panel, CONFIG, horizon)
    assert len(folds) == 3
    for fold in folds:
        train, val, test = panel.loc[fold.train], panel.loc[fold.validation], panel.loc[fold.test]
        assert len(train) and len(val) and len(test), f"{fold.name} has an empty split"
        assert train["target_end_date"].max() < val["date"].min(), "training labels end before validation"
        assert val["target_end_date"].max() < test["date"].min(), "validation labels end before test"
        assert train["date"].max() < val["date"].min() < test["date"].min()
        assert test["target_end_date"].max() < pd.Timestamp("2025-01-01"), "never touches the holdout year"
        assert set(fold.train).isdisjoint(fold.validation) and set(fold.validation).isdisjoint(fold.test)


def test_long_horizon_shifts_test_years():
    folds = walk_forward_folds(make_panel(252), CONFIG, 252)
    assert [f.name for f in folds] == ["test_2021", "test_2022", "test_2023"]


def test_purge_removes_overlapping_rows():
    panel = make_panel(21)
    fold = walk_forward_folds(panel, CONFIG, 21)[0]
    train, val = panel.loc[fold.train], panel.loc[fold.validation]
    gap_days = (val["date"].min() - train["date"].max()).days
    assert gap_days >= 21, "about a horizon of sessions before validation is purged"


@pytest.mark.parametrize("horizon", [21, 252])
def test_final_split_keeps_holdout_separate(horizon):
    panel = make_panel(horizon)
    train, val, holdout = final_split(panel, CONFIG, horizon)
    assert panel.loc[train, "target_end_date"].max() < panel.loc[val, "date"].min()
    assert panel.loc[val, "target_end_date"].max() < pd.Timestamp("2025-01-01")
    assert (panel.loc[holdout, "date"].dt.year == 2025).all() and len(holdout)
