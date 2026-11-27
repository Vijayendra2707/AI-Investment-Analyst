"""Technical indicators, interpretation rules, agent fallbacks and the API endpoint."""

import numpy as np
import pandas as pd
import pytest

import tools.technical_analysis as ta
from models.company_model import Company


def ohlcv(closes) -> pd.DataFrame:
    closes = np.asarray(closes, dtype=float)
    dates = pd.bdate_range("2024-01-01", periods=len(closes))
    return pd.DataFrame({
        "open": closes, "high": closes * 1.01, "low": closes * 0.99, "close": closes,
        "volume": np.full(len(closes), 1_000_000.0),
    }, index=dates)


def random_walk(n=400, seed=0, drift=0.0005):
    rng = np.random.default_rng(seed)
    return 100 * np.exp(np.cumsum(rng.normal(drift, 0.015, n)))


def test_rsi_bounds_and_extremes():
    rising = pd.Series(np.arange(1, 60, dtype=float))
    falling = rising[::-1].reset_index(drop=True)
    assert ta.rsi(rising).iloc[-1] == pytest.approx(100)
    assert ta.rsi(falling).iloc[-1] == pytest.approx(0)
    values = ta.rsi(pd.Series(random_walk())).dropna()
    assert values.between(0, 100).all()


def test_macd_positive_in_steady_uptrend():
    frame = ta.macd(pd.Series(np.linspace(100, 200, 120)))
    assert frame["macd"].iloc[-1] > 0


def test_bollinger_and_atr():
    close = pd.Series(random_walk())
    bands = ta.bollinger(close)
    last = bands.dropna().iloc[-1]
    assert last["lower"] < last["middle"] < last["upper"]
    assert (ta.atr(ohlcv(close)).dropna() > 0).all()


@pytest.mark.parametrize(
    "args,expected",
    [
        ((110, 105, 100, 99), "Uptrend"),
        ((90, 95, 100, 101), "Downtrend"),
        ((101, 95, 100, 99), "Sideways / mixed"),
        ((100, None, 100, 99), "Insufficient history"),
    ],
)
def test_trend_rules(args, expected):
    assert ta.classify_trend(*args) == expected


def test_momentum_and_volatility_rules():
    assert ta.classify_momentum(75) == "Overbought"
    assert ta.classify_momentum(25) == "Oversold"
    assert ta.classify_momentum(50) == "Neutral"
    assert ta.classify_volatility(0.5, 0.3) == "Elevated"
    assert ta.classify_volatility(0.2, 0.3) == "Low"
    assert ta.classify_volatility(0.3, 0.3) == "Normal"


def test_compute_technicals_shape():
    result = ta.compute_technicals(ohlcv(random_walk(400)))
    assert result["sessions"] == 400
    assert len(result["series"]) == ta.SERIES_SESSIONS
    i = result["indicators"]
    assert i["sma_50"] == pytest.approx(ohlcv(random_walk(400))["close"].tail(50).mean(), rel=1e-6)
    assert result["trend"] in {"Uptrend", "Downtrend", "Sideways / mixed"}
    assert any(s["indicator"] == "RSI" for s in result["signals"])
    assert "Trend:" in result["summary"]


def test_strong_uptrend_is_classified_up():
    result = ta.compute_technicals(ohlcv(np.linspace(100, 300, 300)))
    assert result["trend"] == "Uptrend"
    assert result["momentum"] == "Overbought"


def test_short_history_raises():
    with pytest.raises(ta.InsufficientHistory):
        ta.compute_technicals(ohlcv(random_walk(30)))


def test_history_falls_back_to_yahoo(monkeypatch):
    def fmp_down(*args, **kwargs):
        raise RuntimeError("quota")

    rows = [{"date": d.date().isoformat(), "open": 1.0, "high": 1.1, "low": 0.9, "close": 1.0, "volume": 10.0}
            for d in pd.bdate_range("2025-01-01", periods=80)]
    monkeypatch.setattr(ta, "_get", fmp_down)
    monkeypatch.setattr(ta, "yahoo_history", lambda ticker, start: rows)
    frame, source = ta.daily_history("RELIANCE.NS")
    assert source == "Yahoo Finance" and len(frame) == 80


def test_technical_agent_never_fails(monkeypatch):
    import agents.technical_agent as agent

    def missing(ticker):
        raise ta.NotCovered(ticker)

    monkeypatch.setattr(agent, "get_technicals", missing)
    public = Company(input_name="X", company_name="X Corp", ticker="XXX", exchange="NYSE", is_public=True)
    private = Company(input_name="P", company_name="Private", ticker=None, exchange="Unknown", is_public=False)
    out = agent.technical_agent({"companies": [public, private]})["technicals"]
    assert out["XXX"]["available"] is False and "no price history" in out["XXX"]["summary"]
    assert "not publicly listed" in out["P"]["summary"]


def test_technical_agent_compacts_result(monkeypatch):
    import agents.technical_agent as agent

    full = ta.compute_technicals(ohlcv(random_walk(400)))
    full.update(ticker="AAA", source="test")
    monkeypatch.setattr(agent, "get_technicals", lambda ticker: full)
    company = Company(input_name="A", company_name="A Inc", ticker="AAA", exchange="NYSE", is_public=True)
    out = agent.technical_agent({"companies": [company]})["technicals"]["AAA"]
    assert out["available"] and "series" not in out, "chart series never go into agent prompts"
    assert set(out["indicators"]) == set(agent.COMPACT_INDICATORS)


def test_technical_text_for_prompts():
    from agents.risk_agent import _technical_text

    assert _technical_text(None) == "Not available for this workflow."
    assert "unavailable" in _technical_text({"available": False, "summary": "Technical analysis unavailable: x."})
    text = _technical_text({"available": True, "summary": "Trend: Uptrend.", "signals": [{"observation": "RSI 72 overbought."}]})
    assert "Uptrend" in text and "RSI 72" in text


def test_technicals_endpoint(client, make_user, monkeypatch):
    full = ta.compute_technicals(ohlcv(random_walk(400)))
    full.update(ticker="AAA", source="test")
    monkeypatch.setattr(ta, "get_technicals", lambda ticker: full)
    headers, _ = make_user()
    data = client.get("/market/AAA/technicals", headers=headers).json()["data"]
    assert data["trend"] == full["trend"] and len(data["series"]) == ta.SERIES_SESSIONS
    assert client.get("/market/AAA/technicals").status_code == 401
    assert client.get("/market/bad ticker!/technicals", headers=headers).status_code in (400, 404)


def test_hybrid_includes_technical_summary(monkeypatch):
    from services import hybrid_recommendation as hybrid

    company = Company(input_name="N", company_name="NVIDIA", ticker="NVDA", exchange="NASDAQ", is_public=True)
    result = hybrid.build_hybrid(company, {"recommendation": "HOLD", "investment_horizon": "Short Term", "summary": "s", "concerns": []},
                                 predictions={}, technical={"available": True, "summary": "Trend: Downtrend."})
    assert result["technical_analysis"] == "Trend: Downtrend."
