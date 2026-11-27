"""
Read-only access to the ML predictions, and the rules for using them as
evidence in recommendations.

Nothing here trains, rescores or changes model results: it reads
ML/artifacts/v1/predictions.json (written by `python -m ML.src.predict`) and
decides, deterministically, which horizons may support a recommendation.

Rules
- Only "validated" (primary emphasis) and "promising" (secondary emphasis)
  horizons are eligible; "weak_evidence" and "no_edge" are excluded.
- Predictions older than STALE_AFTER_DAYS are excluded.
- A horizon is only used if it matches the recommendation's investment horizon
  (a 12-month signal never supports a short-term call).
- Percentiles are relative ranks among same-market peers. They're bucketed
  into thirds for the agreement check; no other arithmetic is done with them.
"""

import json
from datetime import date
from pathlib import Path

PREDICTIONS_PATH = Path(__file__).resolve().parents[1] / "ML" / "artifacts" / "v1" / "predictions.json"
STALE_AFTER_DAYS = 7

ELIGIBLE = {"validated": "primary", "promising": "secondary"}
STATUS_LABELS = {
    "validated": "Validated",
    "promising": "Promising",
    "weak_evidence": "Weak evidence",
    "no_edge": "No edge",
}

# Recommendation investment horizons and the ML horizons that may support them.
HORIZON_MATCH = {
    "Short Term": ["1M", "3M"],   # up to ~3 months
    "Medium Term": ["6M"],        # ~3 to 12 months
    "Long Term": ["12M"],         # 12 months or more
}

FAVORABLE_FROM = 66.7   # top third of the market
UNFAVORABLE_UNTIL = 33.3  # bottom third

LIMITATIONS = [
    "ML ranks compare the stock with same-market peers on expected return relative to the market benchmark; they are not price targets, probabilities or expected returns.",
    "Models were trained on 103 current large-cap stocks, so historical results carry survivorship bias.",
    "Validation statuses come from purged walk-forward tests and a 2025 holdout; 'Promising' means the holdout had few independent periods.",
    "The 2025 holdout was viewed once before for an earlier model, so it is not perfectly fresh.",
]

_cache: dict = {"path": None, "mtime": None, "data": None}


def load_predictions(path: Path | None = None) -> dict | None:
    """predictions.json contents, re-read only when the file changes. None if missing or unreadable."""
    path = path or PREDICTIONS_PATH
    try:
        mtime = path.stat().st_mtime
    except OSError:
        return None
    if _cache["path"] != path or _cache["mtime"] != mtime:
        try:
            _cache["data"] = json.loads(path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            return None
        _cache.update(path=path, mtime=mtime)
    return _cache["data"]


def is_stale(as_of: str, today: date | None = None) -> bool:
    return ((today or date.today()) - date.fromisoformat(as_of)).days > STALE_AFTER_DAYS


def stock_evidence(ticker: str | None, predictions: dict | None = None, today: date | None = None) -> dict:
    """
    Every ML horizon for one stock, each marked eligible or excluded with a reason.
    Never raises: missing files, unknown tickers or malformed data return
    {"available": False, "reason": ...}.
    """
    if not ticker:
        return {"available": False, "reason": "No listed ticker for this company.", "horizons": []}

    data = predictions if predictions is not None else load_predictions()
    if not data:
        return {"available": False, "reason": "ML predictions haven't been generated.", "horizons": []}

    try:
        prediction = data["predictions"].get(ticker.upper())
        if prediction is None:
            return {"available": False, "reason": "Stock isn't in the ML research universe (103 large caps).", "horizons": []}

        market = prediction["market"]
        stale = is_stale(prediction["as_of"], today)
        horizons = []
        for key, values in prediction["horizons"].items():
            info = data["horizons"].get(key, {})
            status = info.get("status", {}).get(market, "no_edge")
            evaluation = info.get("evaluation", {}).get(market, {})
            acceptance = info.get("acceptance", {}).get(market, {})
            entry = {
                "horizon": key,
                "horizon_trading_days": info.get("horizon_trading_days"),
                "percentile": values["percentile"],
                "rank": values["rank"],
                "universe_size": values["universe_size"],
                "status": status,
                "status_label": STATUS_LABELS.get(status, status),
                "selected_model": info.get("selected_model"),
                "holdout_ic": evaluation.get("holdout_mean_ic"),
                "holdout_ic_95ci": evaluation.get("holdout_ic_95ci"),
                "walk_forward_ics": evaluation.get("walk_forward_ics", []),
                "holdout_independent_periods": acceptance.get("holdout_independent_periods"),
                "eligible": False,
                "emphasis": None,
                "exclusion_reason": None,
            }
            if stale:
                entry["exclusion_reason"] = f"Prediction is stale (as of {prediction['as_of']})."
            elif status not in ELIGIBLE:
                entry["exclusion_reason"] = f"Model status is {STATUS_LABELS.get(status, status)}: no reliable out-of-sample edge."
            else:
                entry["eligible"] = True
                entry["emphasis"] = ELIGIBLE[status]
            horizons.append(entry)
    except (KeyError, TypeError, ValueError):
        return {"available": False, "reason": "ML predictions file is malformed.", "horizons": []}

    order = {"1M": 0, "3M": 1, "6M": 2, "12M": 3}
    horizons.sort(key=lambda h: order.get(h["horizon"], 9))
    return {
        "available": True,
        "ticker": prediction["ticker"],
        "market": market,
        "as_of": prediction["as_of"],
        "generated_at": data.get("generated_at"),
        "stale": stale,
        "horizons": horizons,
    }


def bucket(percentile: float) -> str:
    if percentile >= FAVORABLE_FROM:
        return "favorable"
    if percentile <= UNFAVORABLE_UNTIL:
        return "unfavorable"
    return "neutral"


def match_evidence(evidence: dict, investment_horizon: str | None) -> tuple[list[dict], list[dict]]:
    """Split horizons into (used, excluded) for a given recommendation horizon."""
    allowed = HORIZON_MATCH.get(investment_horizon or "", [])
    used, excluded = [], []
    for h in evidence.get("horizons", []):
        if not h["eligible"]:
            excluded.append({**h, "reason": h["exclusion_reason"]})
        elif h["horizon"] not in allowed:
            excluded.append({**h, "reason": f"Horizon doesn't match the {investment_horizon or 'unknown'} recommendation."})
        else:
            used.append({**h, "signal": bucket(h["percentile"])})
    # Validated evidence first.
    used.sort(key=lambda h: 0 if h["emphasis"] == "primary" else 1)
    return used, excluded


def ml_outlook(used: list[dict]) -> str:
    """favorable / unfavorable / neutral / mixed / unavailable from matched eligible horizons."""
    if not used:
        return "unavailable"
    primary = [h for h in used if h["emphasis"] == "primary"] or used
    signals = {h["signal"] for h in primary}
    return signals.pop() if len(signals) == 1 else "mixed"


def agreement(fundamental: str, outlook: str) -> str:
    """Aligned / Conflicting / Mixed / Unavailable between the research view and the ML outlook."""
    if outlook == "unavailable":
        return "Unavailable"
    view = (fundamental or "").upper()
    if outlook == "mixed":
        return "Mixed"
    if (view == "BUY" and outlook == "favorable") or (view == "SELL" and outlook == "unfavorable") or (view == "HOLD" and outlook == "neutral"):
        return "Aligned"
    if (view == "BUY" and outlook == "unfavorable") or (view == "SELL" and outlook == "favorable"):
        return "Conflicting"
    return "Mixed"
