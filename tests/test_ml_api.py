import json

import pytest

PREDICTIONS = {
    "generated_at": "2026-11-27T00:00:00+00:00",
    "model": {"model_name": "test", "model_version": "v2", "trained_at": "2026-11-27", "status_note": "n"},
    "horizons": {
        "3M": {"horizon_trading_days": 63, "selected_model": "xgboost", "status": {"US": "weak_evidence"},
               "acceptance": {}, "evaluation": {}, "train_period": ["2011", "2023"], "holdout_period": ["2025", "2025"]},
    },
    "as_of": {"US": "2099-01-01"},
    "predictions": {
        "AAA": {"ticker": "AAA", "market": "US", "sector": "Tech", "as_of": "2099-01-01",
                "horizons": {"3M": {"score": 0.2, "percentile": 90.0, "rank": 1, "universe_size": 2, "drivers": [{"feature": "ret_21"}]}}},
        "BBB": {"ticker": "BBB", "market": "US", "sector": "Tech", "as_of": "2099-01-01",
                "horizons": {"3M": {"score": 0.1, "percentile": 40.0, "rank": 2, "universe_size": 2, "drivers": []}}},
    },
}


@pytest.fixture
def predictions_file(tmp_path, monkeypatch):
    from api.routers import ml

    path = tmp_path / "predictions.json"
    path.write_text(json.dumps(PREDICTIONS), encoding="utf-8")
    from services import ml_signals

    monkeypatch.setattr(ml, "PREDICTIONS_PATH", path)
    monkeypatch.setattr(ml_signals, "_cache", {"path": None, "mtime": None, "data": None})
    return path


def test_signal_for_universe_stock(client, make_user, predictions_file):
    headers, _ = make_user()
    data = client.get("/ml/signal/aaa", headers=headers).json()["data"]
    assert data["prediction"]["horizons"]["3M"]["percentile"] == 90.0
    assert data["model"]["horizons"]["3M"]["status"]["US"] == "weak_evidence"
    assert data["model"]["stale"] is False


def test_unknown_ticker_and_bad_input(client, make_user, predictions_file):
    headers, _ = make_user()
    assert client.get("/ml/signal/ZZZ", headers=headers).status_code == 404
    assert client.get("/ml/rankings?horizon=2Y", headers=headers).status_code == 422
    assert client.get("/ml/rankings?horizon=12M", headers=headers).status_code == 404, "horizon not trained"


def test_rankings_sorted_without_drivers(client, make_user, predictions_file):
    headers, _ = make_user()
    rows = client.get("/ml/rankings?horizon=3M", headers=headers).json()["data"]["rankings"]
    assert [r["ticker"] for r in rows] == ["AAA", "BBB"]
    assert "drivers" not in rows[0]


def test_missing_predictions_file(client, make_user, monkeypatch, tmp_path):
    from api.routers import ml

    monkeypatch.setattr(ml, "PREDICTIONS_PATH", tmp_path / "missing.json")
    headers, _ = make_user()
    assert client.get("/ml/signal/AAA", headers=headers).status_code == 503
