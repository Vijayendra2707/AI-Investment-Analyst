"""
Experimental ML ranking signals for several horizons.

Serves precomputed predictions (ML/artifacts/v1/predictions.json, written by
`python -m ML.src.predict`). No model runs inside the request.
"""

import re
from datetime import date
from pathlib import Path

from fastapi import APIRouter, Depends, Query

from api.responses import error_response, success_response
from api.routers.auth import get_current_user
from services.ml_signals import load_predictions

router = APIRouter(prefix="/ml", tags=["ML"], dependencies=[Depends(get_current_user)])

PREDICTIONS_PATH = Path(__file__).resolve().parents[2] / "ML" / "artifacts" / "v1" / "predictions.json"
STALE_AFTER_DAYS = 7
TICKER_PATTERN = re.compile(r"^[A-Za-z0-9.\-^]{1,15}$")
UNAVAILABLE = "ML predictions haven't been generated. Run: python -m ML.src.predict"

def _load() -> dict | None:
    return load_predictions(PREDICTIONS_PATH)


def _model_info(data: dict) -> dict:
    newest = max(date.fromisoformat(d) for d in data["as_of"].values())
    return {
        **data["model"],
        "horizons": data["horizons"],
        "as_of": data["as_of"],
        "generated_at": data["generated_at"],
        "stale": (date.today() - newest).days > STALE_AFTER_DAYS,
    }


@router.get("/signal/{ticker}")
def signal(ticker: str):
    if not TICKER_PATTERN.match(ticker):
        return error_response("Invalid ticker", 400)
    data = _load()
    if data is None:
        return error_response(UNAVAILABLE, 503)
    prediction = data["predictions"].get(ticker.upper())
    if prediction is None:
        return error_response("This stock isn't in the ML research universe", 404)
    return success_response({"model": _model_info(data), "prediction": prediction})


@router.get("/rankings")
def rankings(
    horizon: str = Query(default="3M", pattern="^(1M|3M|6M|12M)$"),
    market: str | None = Query(default=None, pattern="^(US|IN)$"),
):
    data = _load()
    if data is None:
        return error_response(UNAVAILABLE, 503)
    if horizon not in data["horizons"]:
        return error_response(f"No model trained for horizon {horizon}", 404)
    rows = []
    for p in data["predictions"].values():
        h = p["horizons"].get(horizon)
        if h is None or (market and p["market"] != market):
            continue
        rows.append({"ticker": p["ticker"], "market": p["market"], "sector": p["sector"], "as_of": p["as_of"],
                     **{k: v for k, v in h.items() if k != "drivers"}})
    rows.sort(key=lambda r: (r["market"], r["rank"]))
    return success_response({"model": _model_info(data), "horizon": horizon, "rankings": rows})
