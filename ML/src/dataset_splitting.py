"""
Expanding walk-forward splits with purging (model_config.data_splits),
generalised to any label horizon.

Fold for test year Y:
  test        = dates in Y whose label ends before the holdout year
  validation  = the year of dates ending one horizon before Y starts,
                keeping only rows whose label ends before Y
  train       = everything from train_start up to validation, keeping only
                rows whose label ends before validation starts (purge)
For long horizons the test years shift earlier so that test labels can still
finish before the holdout year. The holdout year is never part of any fold.
"""

from dataclasses import dataclass

import pandas as pd

from ML.src.common import load_config

TRADING_TO_CALENDAR = 365.25 / 252


@dataclass
class Fold:
    name: str
    train: pd.Index
    validation: pd.Index
    test: pd.Index


def _year_bounds(year: int) -> tuple[pd.Timestamp, pd.Timestamp]:
    return pd.Timestamp(f"{year}-01-01"), pd.Timestamp(f"{year}-12-31")


def _horizon_days(horizon: int) -> pd.Timedelta:
    return pd.Timedelta(days=int(round(horizon * TRADING_TO_CALENDAR)) + 1)


def fold_test_years(horizon: int, splits: dict) -> list[int]:
    """Shift test years back for horizons whose labels would run into the holdout year."""
    shift = 1 if horizon > 126 else 0
    return [year - shift for year in splits["proposed_test_years"]]


def _window(panel: pd.DataFrame, start, end, label_before) -> pd.Index:
    dates, ends = panel["date"], panel["target_end_date"]
    return panel.index[(dates >= start) & (dates <= end) & (ends < label_before)]


def walk_forward_folds(panel: pd.DataFrame, config: dict | None = None, horizon: int = 21) -> list[Fold]:
    """panel needs columns: date, target_end_date. Returns row indices per fold."""
    splits = (config or load_config("model_config"))["data_splits"]
    train_start = pd.Timestamp(splits["train_start"])
    holdout_start, _ = _year_bounds(splits["final_holdout_year"])
    gap = _horizon_days(horizon)

    folds = []
    for test_year in fold_test_years(horizon, splits):
        test_start, test_end = _year_bounds(test_year)
        if test_start >= holdout_start:
            raise ValueError("Test years must precede the final holdout year")
        val_end = test_start - gap
        val_start = val_end - pd.Timedelta(days=365)

        test = _window(panel, test_start, test_end, holdout_start)
        validation = _window(panel, val_start, val_end, test_start)
        train = _window(panel, train_start, val_start - pd.Timedelta(days=1), val_start)
        folds.append(Fold(f"test_{test_year}", train, validation, test))

    return folds


def final_split(panel: pd.DataFrame, config: dict | None = None, horizon: int = 21) -> tuple[pd.Index, pd.Index, pd.Index]:
    """
    Final model: train on everything before the holdout year (purged), use the
    year ending one horizon before the holdout for early stopping, and evaluate
    once on holdout-year dates that have a realised label.
    """
    splits = (config or load_config("model_config"))["data_splits"]
    holdout_start, holdout_end = _year_bounds(splits["final_holdout_year"])
    train_start = pd.Timestamp(splits["train_start"])
    val_end = holdout_start - _horizon_days(horizon)
    val_start = val_end - pd.Timedelta(days=365)

    train = _window(panel, train_start, val_start - pd.Timedelta(days=1), val_start)
    validation = _window(panel, val_start, val_end, holdout_start)
    dates = panel["date"]
    holdout = panel.index[(dates >= holdout_start) & (dates <= holdout_end) & panel["target_end_date"].notna()]
    return train, validation, holdout
