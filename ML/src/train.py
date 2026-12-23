"""
Multi-horizon walk-forward training, model selection and evaluation.

Usage: python -m ML.src.train [--horizons 1M,3M,6M,12M]

For every horizon (common.HORIZONS):
  1. Walk-forward folds (purged, horizon-aware): fit four candidates on
     training data only and score the test year.
       simple_momentum_rank  12-1 momentum rank, no fitting (baseline)
       ridge_regression      linear model on cross-sectional ranks
       xgboost               gradient-boosted trees, early stopping on validation
       blend                 average of the ridge and xgboost ranks
  2. Select the candidate with the best walk-forward IC (ties go to the
     simpler model). Selection never looks at the holdout year.
  3. Train the selected setup on all pre-holdout data and evaluate it ONCE
     on the holdout year; apply the acceptance gates per market.

Inputs are within-date percentile ranks of stock features and the label is
the within-date rank of the volatility-adjusted excess return, so models
learn to order stocks, not to forecast market moves.
"""

import argparse
import pickle
import platform

import numpy as np
import pandas as pd
import sklearn
import xgboost as xgb
from sklearn.linear_model import Ridge

from ML.src.build_dataset import horizon_view, load_panel
from ML.src.common import ARTIFACT_DIR, HORIZON_GROUPS, HORIZONS, REPORT_DIR, SEED, load_config, logger, utc_now, write_json
from ML.src.dataset_splitting import final_split, fold_test_years, walk_forward_folds
from ML.src.evaluate import backtest_top_quintile, summarize
from ML.src.feature_engineering import MODEL_FEATURES

CANDIDATES = ["simple_momentum_rank", "ridge_regression", "xgboost", "blend"]  # simplest first
TIE_TOLERANCE = 0.005  # IC difference treated as "comparable" (prefer simpler)
# Passing the gates on fewer independent (non-overlapping) holdout periods than
# this is reported as "promising", not "validated" (gate: must_report_uncertainty_intervals).
MIN_INDEPENDENT_HOLDOUT_PERIODS = 4

XGB_PARAMS = {
    "n_estimators": 800,
    "learning_rate": 0.02,
    "max_depth": 3,
    "min_child_weight": 300,
    "subsample": 0.7,
    "colsample_bytree": 0.7,
    "reg_lambda": 10.0,
    "objective": "reg:squarederror",
    "tree_method": "hist",
    "random_state": SEED,
    "n_jobs": -1,
    "early_stopping_rounds": 75,
}
RIDGE_ALPHA = 100.0


def add_label(frame: pd.DataFrame) -> pd.DataFrame:
    """Within-(date, market) rank of the target, centred on 0."""
    frame = frame.copy()
    frame["label"] = frame.groupby(["date", "market"])["target"].rank(pct=True) - 0.5
    return frame


def _inputs(frame: pd.DataFrame) -> pd.DataFrame:
    # Ranks are centred on 0, so a missing feature is imputed as "median stock".
    return frame[MODEL_FEATURES].fillna(0.0)


def fit_models(train: pd.DataFrame, validation: pd.DataFrame) -> dict:
    ridge = Ridge(alpha=RIDGE_ALPHA).fit(_inputs(train), train["label"])
    booster = xgb.XGBRegressor(**XGB_PARAMS)
    booster.fit(_inputs(train), train["label"], eval_set=[(_inputs(validation), validation["label"])], verbose=False)
    return {"ridge_regression": ridge, "xgboost": booster}


def _date_rank(frame: pd.DataFrame, values) -> pd.Series:
    return pd.Series(values, index=frame.index).groupby([frame["date"], frame["market"]]).rank(pct=True)


def score(models: dict, frame: pd.DataFrame) -> pd.DataFrame:
    scored = frame.copy()
    scored["score_simple_momentum_rank"] = frame["cs_mom_12_1"]
    ridge = models["ridge_regression"].predict(_inputs(frame))
    boost = models["xgboost"].predict(_inputs(frame))
    scored["score_ridge_regression"] = ridge
    scored["score_xgboost"] = boost
    scored["score_blend"] = (_date_rank(frame, ridge) + _date_rank(frame, boost)) / 2
    return scored


def evaluate_frame(scored: pd.DataFrame, horizon: int, costs: dict, names=CANDIDATES) -> dict:
    return {
        name: {
            "ranking": summarize(scored, f"score_{name}", horizon),
            "backtest": backtest_top_quintile(scored, f"score_{name}", horizon, costs),
        }
        for name in names
    }


def _mean_fold_ic(fold_results: list[dict], model: str, market: str | None = None) -> float | None:
    values = []
    for fold in fold_results:
        ranking = fold["results"][model]["ranking"]
        markets = [market] if market else list(ranking)
        values += [ranking[m]["mean_ic"] for m in markets if m in ranking and ranking[m]["mean_ic"] is not None]
    return float(np.mean(values)) if values else None


def select_model(fold_results: list[dict]) -> tuple[str, dict]:
    """Best mean walk-forward IC across markets; comparable results go to the simpler model."""
    scores = {name: _mean_fold_ic(fold_results, name) for name in CANDIDATES}
    best = max((s for s in scores.values() if s is not None), default=None)
    for name in CANDIDATES:  # simplest first
        if scores[name] is not None and best is not None and scores[name] >= best - TIE_TOLERANCE:
            return name, scores
    return "simple_momentum_rank", scores


def acceptance(model: str, fold_results: list[dict], holdout: dict, gates: dict) -> dict:
    report = {}
    for market in holdout[model]["ranking"]:
        fold_ics = [f["results"][model]["ranking"].get(market, {}).get("mean_ic") for f in fold_results]
        fold_ics = [ic for ic in fold_ics if ic is not None]
        mean_ic = float(np.mean(fold_ics)) if fold_ics else None
        if model == "simple_momentum_rank":
            beats = True  # it is the baseline
        else:
            beats = (mean_ic or -1) > (_mean_fold_ic(fold_results, "simple_momentum_rank", market) or -1)
        holdout_ic = holdout[model]["ranking"][market]["mean_ic"]
        periods = holdout[model]["ranking"][market]["independent_periods"]
        bt = holdout[model]["backtest"].get(market, {})
        result = {
            "walk_forward_mean_ic": round(mean_ic, 4) if mean_ic is not None else None,
            "holdout_mean_ic": holdout_ic,
            "mean_ic_above_minimum": bool(mean_ic is not None and mean_ic >= gates["proposed_minimum_mean_ic"]),
            "positive_ic_in_most_folds": sum(ic > 0 for ic in fold_ics) > len(fold_ics) / 2,
            "beats_momentum_baseline": bool(beats),
            "holdout_ic_positive": bool(holdout_ic is not None and holdout_ic > 0),
            "holdout_net_active_return_positive": bool(bt.get("annualized_active_return", -1) > 0),
        }
        result["passes_all"] = all(v for k, v in result.items() if isinstance(v, bool))
        result["holdout_independent_periods"] = periods
        if result["passes_all"] and periods >= MIN_INDEPENDENT_HOLDOUT_PERIODS:
            result["status"] = "validated"
        elif result["passes_all"]:
            result["status"] = "promising"
        elif result["positive_ic_in_most_folds"] and (mean_ic or 0) > 0 and result["holdout_ic_positive"]:
            result["status"] = "weak_evidence"
        else:
            result["status"] = "no_edge"
        report[market] = result
    return report


def global_importance(models: dict, model_name: str, sample: pd.DataFrame) -> list[dict]:
    if model_name == "ridge_regression":
        importance = np.abs(models["ridge_regression"].coef_) * _inputs(sample).std().values
    elif model_name == "simple_momentum_rank":
        importance = np.array([1.0 if f == "cs_mom_12_1" else 0.0 for f in MODEL_FEATURES])
    else:
        try:
            import shap

            importance = np.abs(shap.TreeExplainer(models["xgboost"]).shap_values(_inputs(sample))).mean(axis=0)
        except Exception as exc:
            logger.warning("SHAP unavailable (%s); using gain importance", exc)
            gains = models["xgboost"].get_booster().get_score(importance_type="gain")
            importance = np.array([gains.get(f"f{i}", gains.get(f, 0.0)) for i, f in enumerate(MODEL_FEATURES)])
    order = np.argsort(importance)[::-1]
    return [{"feature": MODEL_FEATURES[i], "importance": round(float(importance[i]), 5)} for i in order]


def run_horizon(panel: pd.DataFrame, key: str, model_config: dict) -> dict:
    horizon = HORIZONS[key]
    costs = model_config["backtest"]["round_trip_cost_bps"]
    data = add_label(horizon_view(panel, key).dropna(subset=["target"]).reset_index(drop=True))
    logger.info("[%s] %s labelled rows", key, len(data))

    fold_results = []
    for fold in walk_forward_folds(data, model_config, horizon):
        train, val, test = data.loc[fold.train], data.loc[fold.validation], data.loc[fold.test]
        if min(len(train), len(val), len(test)) == 0:
            logger.warning("[%s] %s skipped: empty split", key, fold.name)
            continue
        models = fit_models(train, val)
        results = evaluate_frame(score(models, test), horizon, costs)
        fold_results.append({
            "fold": fold.name,
            "rows": {"train": len(train), "validation": len(val), "test": len(test)},
            "periods": {
                "train": [str(train["date"].min().date()), str(train["date"].max().date())],
                "validation": [str(val["date"].min().date()), str(val["date"].max().date())],
                "test": [str(test["date"].min().date()), str(test["date"].max().date())],
            },
            "xgboost_best_iteration": int(models["xgboost"].best_iteration),
            "results": results,
        })
        logger.info("[%s] %s IC %s", key, fold.name,
                    {n: {m: v["mean_ic"] for m, v in results[n]["ranking"].items()} for n in CANDIDATES})

    selected, selection_scores = select_model(fold_results)
    logger.info("[%s] selected %s (walk-forward IC %s)", key, selected, {k: round(v, 4) if v else v for k, v in selection_scores.items()})

    # Final fit and one-time holdout evaluation.
    train_idx, val_idx, holdout_idx = final_split(data, model_config, horizon)
    train, val, holdout = data.loc[train_idx], data.loc[val_idx], data.loc[holdout_idx]
    final = fit_models(train, val)
    holdout_results = evaluate_frame(score(final, holdout), horizon, costs)
    gates = acceptance(selected, fold_results, holdout_results, model_config["acceptance_gates"])
    logger.info("[%s] holdout IC %s | status %s", key,
                {m: v["mean_ic"] for m, v in holdout_results[selected]["ranking"].items()},
                {m: g["status"] for m, g in gates.items()})

    ARTIFACT_DIR.mkdir(parents=True, exist_ok=True)
    final["xgboost"].save_model(ARTIFACT_DIR / f"model_{key}_xgboost.json")
    with open(ARTIFACT_DIR / f"model_{key}_ridge.pkl", "wb") as f:
        pickle.dump(final["ridge_regression"], f)

    metadata = {
        "horizon_key": key,
        "horizon_trading_days": horizon,
        "selected_model": selected,
        "selection_walk_forward_ic": selection_scores,
        "features": MODEL_FEATURES,
        "xgboost_params": XGB_PARAMS,
        "ridge_alpha": RIDGE_ALPHA,
        "xgboost_best_iteration": int(final["xgboost"].best_iteration),
        "train_period": [str(train["date"].min().date()), str(train["date"].max().date())],
        "validation_period": [str(val["date"].min().date()), str(val["date"].max().date())],
        "holdout_period": [str(holdout["date"].min().date()), str(holdout["date"].max().date())] if len(holdout) else None,
        "test_years": fold_test_years(horizon, model_config["data_splits"]),
        "acceptance": gates,
    }
    importance = global_importance(final, selected, train.sample(min(5000, len(train)), random_state=SEED))
    return {"metadata": metadata, "walk_forward": fold_results, "holdout": holdout_results, "feature_importance": importance}


def main(keys: list[str] | None = None):
    model_config = load_config("model_config")
    panel = load_panel()
    keys = keys or list(HORIZONS)

    results = {key: run_horizon(panel, key, model_config) for key in keys}

    index = {
        "model_name": "AlphaFlow cross-sectional ranker",
        "model_version": "v2",
        "trained_at": utc_now(),
        "horizon_groups": HORIZON_GROUPS,
        "target": "Within-market rank of the volatility-adjusted excess return vs the market benchmark",
        "random_seed": SEED,
        "library_versions": {"xgboost": xgb.__version__, "sklearn": sklearn.__version__, "pandas": pd.__version__, "python": platform.python_version()},
        "status_note": (
            "Artifacts stay experimental until a person reviews the holdout results. "
            "The 2025 holdout was viewed once before for an earlier 20-day model, so it is not perfectly fresh."
        ),
        "horizons": {key: r["metadata"] for key, r in results.items()},
    }
    existing = ARTIFACT_DIR / "models.json"
    if existing.exists() and keys != list(HORIZONS):
        import json
        previous = json.loads(existing.read_text(encoding="utf-8"))
        index["horizons"] = {**previous.get("horizons", {}), **index["horizons"]}
    write_json(ARTIFACT_DIR / "models.json", index)
    write_json(ARTIFACT_DIR / "config_snapshot.json", {"model_config": model_config, "data_config": load_config("data_config")})
    write_json(REPORT_DIR / "evaluation.json", {
        "generated_at": utc_now(),
        "horizons": {key: {k: v for k, v in r.items() if k != "metadata"} | {"selected_model": r["metadata"]["selected_model"], "acceptance": r["metadata"]["acceptance"]} for key, r in results.items()},
        "notes": [
            "IC = Spearman rank correlation between model score and realised excess return vs the market benchmark, per market and date.",
            "95% CIs use non-overlapping periods only (one per horizon length), so long horizons have few independent periods.",
            "Model selection uses walk-forward folds only; the holdout year is scored once afterwards.",
            "Universe is current large caps: results are subject to survivorship bias.",
        ],
    })
    logger.info("Saved models.json and evaluation.json")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--horizons", default=None, help="Comma-separated subset, e.g. 1M,12M")
    args = parser.parse_args()
    main(args.horizons.split(",") if args.horizons else None)
