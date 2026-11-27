"""
Scores the latest date for every stock and every trained horizon.

Usage:
  python -m ML.src.data_collection   # refresh prices first
  python -m ML.src.predict

Writes ML/artifacts/v1/predictions.json, which the API serves. Features come
from the same build_dataset / feature_engineering code used in training (see
ML/tests/test_feature_parity.py).
"""

import json
import pickle

import numpy as np
import pandas as pd
import xgboost as xgb

from ML.src.build_dataset import ticker_frame
from ML.src.common import ARTIFACT_DIR, REPORT_DIR, logger, market_benchmarks, universe_entries, utc_now, write_json
from ML.src.feature_engineering import MODEL_FEATURES, add_cross_sectional_features, add_rank_features

PREDICTIONS_PATH = ARTIFACT_DIR / "predictions.json"


def load_index() -> dict:
    index = json.loads((ARTIFACT_DIR / "models.json").read_text(encoding="utf-8"))
    for key, meta in index["horizons"].items():
        if meta["features"] != MODEL_FEATURES:
            raise RuntimeError(f"Feature list for {key} differs from the trained model; retrain before predicting")
    return index


def load_models(key: str) -> dict:
    booster = xgb.XGBRegressor()
    booster.load_model(ARTIFACT_DIR / f"model_{key}_xgboost.json")
    with open(ARTIFACT_DIR / f"model_{key}_ridge.pkl", "rb") as f:
        ridge = pickle.load(f)
    return {"xgboost": booster, "ridge_regression": ridge}


def latest_features() -> pd.DataFrame:
    """Model inputs for each market's most recent trading date (same steps as build_panel)."""
    benchmarks = market_benchmarks()
    frames = [f for e in universe_entries() if (f := ticker_frame(e, benchmarks, {})) is not None]
    panel = pd.concat(frames, ignore_index=True)
    last_dates = panel.groupby("market")["date"].max()
    latest = panel[panel["date"] == panel["market"].map(last_dates)]
    latest = latest.dropna(subset=["ret_252", "vol_63"]).reset_index(drop=True)
    latest = add_rank_features(latest)
    return add_cross_sectional_features(latest)


def _inputs(frame: pd.DataFrame) -> pd.DataFrame:
    return frame[MODEL_FEATURES].fillna(0.0)


def model_scores(name: str, models: dict, frame: pd.DataFrame) -> np.ndarray:
    if name == "simple_momentum_rank":
        return frame["cs_mom_12_1"].to_numpy()
    if name == "ridge_regression":
        return models["ridge_regression"].predict(_inputs(frame))
    boost = models["xgboost"].predict(_inputs(frame))
    if name == "xgboost":
        return boost
    ridge = models["ridge_regression"].predict(_inputs(frame))
    by_market = frame["market"]
    rank = lambda v: pd.Series(v, index=frame.index).groupby(by_market).rank(pct=True)  # noqa: E731
    return ((rank(ridge) + rank(boost)) / 2).to_numpy()


def contributions(name: str, models: dict, frame: pd.DataFrame) -> np.ndarray | None:
    """Per-stock feature contributions for the selected model."""
    if name == "simple_momentum_rank":
        values = np.zeros((len(frame), len(MODEL_FEATURES)))
        values[:, MODEL_FEATURES.index("cs_mom_12_1")] = frame["cs_mom_12_1"].fillna(0).to_numpy()
        return values
    if name == "ridge_regression":
        return _inputs(frame).to_numpy() * models["ridge_regression"].coef_
    try:
        import shap

        return shap.TreeExplainer(models["xgboost"]).shap_values(_inputs(frame))
    except Exception as exc:
        logger.warning("Per-stock explanations unavailable: %s", exc)
        return None


def evaluation_summary() -> dict:
    path = REPORT_DIR / "evaluation.json"
    if not path.exists():
        return {}
    report = json.loads(path.read_text(encoding="utf-8"))
    summary = {}
    for key, result in report["horizons"].items():
        model = result["selected_model"]
        summary[key] = {
            market: {
                "holdout_mean_ic": values["mean_ic"],
                "holdout_ic_95ci": values["ic_95ci"],
                "walk_forward_ics": [f["results"][model]["ranking"].get(market, {}).get("mean_ic") for f in result["walk_forward"]],
                "momentum_baseline_holdout_ic": result["holdout"]["simple_momentum_rank"]["ranking"].get(market, {}).get("mean_ic"),
            }
            for market, values in result["holdout"][model]["ranking"].items()
        }
    return summary


def predict() -> dict:
    index = load_index()
    latest = latest_features()
    evaluation = evaluation_summary()

    predictions: dict[str, dict] = {
        row["ticker"]: {"ticker": row["ticker"], "market": row["market"], "sector": row["sector"],
                        "as_of": row["date"].date().isoformat(), "horizons": {}}
        for _, row in latest.iterrows()
    }
    horizons_info = {}

    for key, meta in index["horizons"].items():
        name = meta["selected_model"]
        models = load_models(key)
        frame = latest.copy()
        frame["score"] = model_scores(name, models, frame)
        frame["percentile"] = frame.groupby("market")["score"].rank(pct=True) * 100
        frame["rank"] = frame.groupby("market")["score"].rank(ascending=False, method="min").astype(int)
        frame["universe_size"] = frame.groupby("market")["ticker"].transform("count")
        values = contributions(name, models, frame)

        for i, row in frame.iterrows():
            drivers = []
            if values is not None:
                for j in np.argsort(np.abs(values[i]))[::-1][:5]:
                    if values[i][j] == 0:
                        continue
                    feature = MODEL_FEATURES[j]
                    drivers.append({
                        "feature": feature.removeprefix("cs_"),
                        "cross_sectional_rank": None if pd.isna(row[feature]) else round(float(row[feature]) + 0.5, 3),
                        "contribution": round(float(values[i][j]), 5),
                    })
            predictions[row["ticker"]]["horizons"][key] = {
                "score": round(float(row["score"]), 5),
                "percentile": round(float(row["percentile"]), 1),
                "rank": int(row["rank"]),
                "universe_size": int(row["universe_size"]),
                "drivers": drivers,
            }

        horizons_info[key] = {
            "horizon_trading_days": meta["horizon_trading_days"],
            "selected_model": name,
            "train_period": meta["train_period"],
            "holdout_period": meta["holdout_period"],
            "status": {m: g["status"] for m, g in meta["acceptance"].items()},
            "acceptance": meta["acceptance"],
            "evaluation": evaluation.get(key, {}),
        }

    output = {
        "generated_at": utc_now(),
        "model": {k: v for k, v in index.items() if k != "horizons"},
        "horizons": horizons_info,
        "as_of": {m: d.date().isoformat() for m, d in latest.groupby("market")["date"].max().items()},
        "predictions": predictions,
    }
    write_json(PREDICTIONS_PATH, output)
    logger.info("Scored %s stocks for %s as of %s", len(predictions), list(horizons_info), output["as_of"])
    return output


if __name__ == "__main__":
    predict()
