"""
Technical analysis from daily prices. Deterministic: no LLM involved.

Indicators use standard textbook definitions (Wilder RSI and ATR, 12/26/9 MACD,
20-day/2-sigma Bollinger Bands). The output describes the current state of
price trend, momentum and volatility; it is not a forecast.

Data: FMP daily history (cached, quota-aware) with Yahoo Finance fallback.
"""

from datetime import date, timedelta

import numpy as np
import pandas as pd

from tools.finance_tool import _get
from tools.market_data import NotCovered, yahoo_history
from utils.cache import cache
from utils.logger import logger

HISTORY_CALENDAR_DAYS = 600  # ~400 sessions: enough for a 200-day average plus a year of series
SERIES_SESSIONS = 252        # chart series length returned to the frontend
CACHE_SECONDS = 15 * 60


class InsufficientHistory(Exception):
    pass


# ---------------------------------------------------------------------------
# Data
# ---------------------------------------------------------------------------

def daily_history(ticker: str, days: int = HISTORY_CALENDAR_DAYS) -> tuple[pd.DataFrame, str]:
    """(OHLCV frame indexed by date, source name). Raises NotCovered if no provider has data."""
    start = date.today() - timedelta(days=days)
    rows, source = None, None
    try:
        data = _get("historical-price-eod/full", {"symbol": ticker, "from": start.isoformat()})
        rows = data if isinstance(data, list) else data.get("historical", []) if isinstance(data, dict) else []
        source = "Financial Modeling Prep"
    except Exception:
        rows = None
    if not rows:
        rows = yahoo_history(ticker, start)  # raises NotCovered
        source = "Yahoo Finance"

    frame = pd.DataFrame(rows)
    if frame.empty or "close" not in frame:
        raise NotCovered(ticker)
    frame["date"] = pd.to_datetime(frame["date"])
    frame = frame.set_index("date").sort_index()
    frame = frame[["open", "high", "low", "close", "volume"]].apply(pd.to_numeric, errors="coerce")
    return frame.dropna(subset=["close"]), source


# ---------------------------------------------------------------------------
# Indicators
# ---------------------------------------------------------------------------

def rsi(close: pd.Series, window: int = 14) -> pd.Series:
    """Wilder's RSI (0-100)."""
    delta = close.diff()
    gain = delta.clip(lower=0).ewm(alpha=1 / window, adjust=False, min_periods=window).mean()
    loss = (-delta.clip(upper=0)).ewm(alpha=1 / window, adjust=False, min_periods=window).mean()
    rs = gain / loss
    out = 100 - 100 / (1 + rs)
    return out.where(loss != 0, 100.0).where(gain.notna())


def macd(close: pd.Series, fast: int = 12, slow: int = 26, signal: int = 9) -> pd.DataFrame:
    line = close.ewm(span=fast, adjust=False).mean() - close.ewm(span=slow, adjust=False).mean()
    sig = line.ewm(span=signal, adjust=False).mean()
    return pd.DataFrame({"macd": line, "signal": sig, "histogram": line - sig})


def atr(frame: pd.DataFrame, window: int = 14) -> pd.Series:
    """Wilder's Average True Range."""
    prev_close = frame["close"].shift(1)
    true_range = pd.concat([
        frame["high"] - frame["low"],
        (frame["high"] - prev_close).abs(),
        (frame["low"] - prev_close).abs(),
    ], axis=1).max(axis=1)
    return true_range.ewm(alpha=1 / window, adjust=False, min_periods=window).mean()


def bollinger(close: pd.Series, window: int = 20, width: float = 2.0) -> pd.DataFrame:
    mid = close.rolling(window).mean()
    std = close.rolling(window).std(ddof=0)
    upper, lower = mid + width * std, mid - width * std
    return pd.DataFrame({"middle": mid, "upper": upper, "lower": lower, "percent_b": (close - lower) / (upper - lower)})


def _num(value, digits: int = 4):
    try:
        value = float(value)
    except (TypeError, ValueError):
        return None
    return round(value, digits) if np.isfinite(value) else None


def _pct_change(close: pd.Series, sessions: int):
    return _num(close.iloc[-1] / close.iloc[-1 - sessions] - 1) if len(close) > sessions else None


# ---------------------------------------------------------------------------
# Interpretation (descriptive rules)
# ---------------------------------------------------------------------------

def classify_trend(price, sma50, sma200, sma200_prior) -> str:
    if None in (price, sma50, sma200, sma200_prior):
        return "Insufficient history"
    rising, falling = sma200 > sma200_prior, sma200 < sma200_prior
    if price > sma50 > sma200 and rising:
        return "Uptrend"
    if price < sma50 < sma200 and falling:
        return "Downtrend"
    return "Sideways / mixed"


def classify_momentum(rsi_value) -> str:
    if rsi_value is None:
        return "Unknown"
    if rsi_value >= 70:
        return "Overbought"
    if rsi_value <= 30:
        return "Oversold"
    return "Neutral"


def classify_volatility(current, typical) -> str:
    if current is None or not typical:
        return "Unknown"
    ratio = current / typical
    if ratio >= 1.25:
        return "Elevated"
    if ratio <= 0.75:
        return "Low"
    return "Normal"


def compute_technicals(frame: pd.DataFrame) -> dict:
    """All indicators, classifications and chart series from an OHLCV frame."""
    if len(frame) < 60:
        raise InsufficientHistory(f"Only {len(frame)} sessions of price history")

    close = frame["close"]
    sma20, sma50, sma200 = (close.rolling(n).mean() for n in (20, 50, 200))
    rsi14 = rsi(close)
    macd_frame = macd(close)
    atr14 = atr(frame)
    bands = bollinger(close)
    returns = close.pct_change()
    vol20 = returns.rolling(20).std() * np.sqrt(252)
    vol_typical = vol20.tail(252).median()

    last = -1
    price = _num(close.iloc[last])
    s50, s200 = _num(sma50.iloc[last]), _num(sma200.iloc[last])
    s200_prior = _num(sma200.iloc[last - 20]) if len(sma200.dropna()) > 20 else None
    rsi_now = _num(rsi14.iloc[last], 2)
    hist = macd_frame["histogram"]
    recent_cross = None
    signs = np.sign(hist.tail(6).dropna())
    if len(signs) >= 2 and (signs.diff().abs() > 0).any():
        recent_cross = "bullish" if signs.iloc[-1] > 0 else "bearish"

    window52 = frame.tail(252)
    high52, low52 = _num(window52["high"].max()), _num(window52["low"].min())
    avg_vol20 = frame["volume"].tail(20).mean()
    avg_vol50 = frame["volume"].tail(50).mean()

    indicators = {
        "price": price,
        "sma_20": _num(sma20.iloc[last]),
        "sma_50": s50,
        "sma_200": s200,
        "price_vs_sma_50": _num(price / s50 - 1) if s50 else None,
        "price_vs_sma_200": _num(price / s200 - 1) if s200 else None,
        "sma_50_vs_200": _num(s50 / s200 - 1) if s50 and s200 else None,
        "rsi_14": rsi_now,
        "macd": _num(macd_frame["macd"].iloc[last]),
        "macd_signal": _num(macd_frame["signal"].iloc[last]),
        "macd_histogram": _num(hist.iloc[last]),
        "macd_recent_crossover": recent_cross,
        "bollinger_upper": _num(bands["upper"].iloc[last]),
        "bollinger_lower": _num(bands["lower"].iloc[last]),
        "bollinger_percent_b": _num(bands["percent_b"].iloc[last], 3),
        "atr_14": _num(atr14.iloc[last]),
        "atr_percent": _num(atr14.iloc[last] / price) if price else None,
        "volatility_20d": _num(vol20.iloc[last]),
        "volatility_typical_1y": _num(vol_typical),
        "return_1m": _pct_change(close, 21),
        "return_3m": _pct_change(close, 63),
        "return_6m": _pct_change(close, 126),
        "high_52w": high52,
        "low_52w": low52,
        "from_52w_high": _num(price / high52 - 1) if high52 else None,
        "from_52w_low": _num(price / low52 - 1) if low52 else None,
        "support_20d": _num(frame["low"].tail(20).min()),
        "resistance_20d": _num(frame["high"].tail(20).max()),
        "support_60d": _num(frame["low"].tail(60).min()),
        "resistance_60d": _num(frame["high"].tail(60).max()),
        "volume_ratio_20_50": _num(avg_vol20 / avg_vol50, 3) if avg_vol50 else None,
    }

    trend = classify_trend(price, s50, s200, s200_prior)
    momentum = classify_momentum(rsi_now)
    volatility = classify_volatility(indicators["volatility_20d"], indicators["volatility_typical_1y"])
    signals = _signals(indicators, trend)

    series_frame = pd.DataFrame({
        "close": close, "sma_50": sma50, "sma_200": sma200, "rsi_14": rsi14,
        "macd": macd_frame["macd"], "macd_signal": macd_frame["signal"], "macd_histogram": hist,
        "bollinger_upper": bands["upper"], "bollinger_lower": bands["lower"],
    }).tail(SERIES_SESSIONS)
    series = [
        {"date": d.date().isoformat(), **{k: _num(v) for k, v in row.items()}}
        for d, row in series_frame.iterrows()
    ]

    return {
        "as_of": frame.index[-1].date().isoformat(),
        "sessions": len(frame),
        "trend": trend,
        "momentum": momentum,
        "volatility": volatility,
        "indicators": indicators,
        "signals": signals,
        "summary": summarize(trend, momentum, volatility, indicators),
        "series": series,
    }


def _signals(i: dict, trend: str) -> list[dict]:
    """Plain-language observations. 'tone' is descriptive, not a trade signal."""
    out = []

    def add(name, text, tone):
        out.append({"indicator": name, "observation": text, "tone": tone})

    if trend != "Insufficient history":
        tone = {"Uptrend": "positive", "Downtrend": "negative"}.get(trend, "neutral")
        add("Trend", f"{trend}: price is {_pct(i['price_vs_sma_50'])} vs its 50-day average and {_pct(i['price_vs_sma_200'])} vs its 200-day average.", tone)
    if i["sma_50_vs_200"] is not None:
        if i["sma_50_vs_200"] > 0:
            add("Moving averages", "50-day average is above the 200-day average (a 'golden cross' configuration).", "positive")
        else:
            add("Moving averages", "50-day average is below the 200-day average (a 'death cross' configuration).", "negative")
    if i["rsi_14"] is not None:
        r = i["rsi_14"]
        if r >= 70:
            add("RSI", f"RSI {r:.0f} is in the overbought zone (70+); strong recent gains, higher pullback risk.", "warning")
        elif r <= 30:
            add("RSI", f"RSI {r:.0f} is in the oversold zone (30 or below); heavy recent selling.", "warning")
        else:
            add("RSI", f"RSI {r:.0f} is in the neutral range (30–70).", "neutral")
    if i["macd_histogram"] is not None:
        direction = "above" if i["macd_histogram"] > 0 else "below"
        text = f"MACD is {direction} its signal line"
        if i["macd_recent_crossover"]:
            text += f", after a {i['macd_recent_crossover']} crossover in the last week"
        add("MACD", text + ".", "positive" if i["macd_histogram"] > 0 else "negative")
    if i["bollinger_percent_b"] is not None:
        b = i["bollinger_percent_b"]
        if b > 1:
            add("Bollinger Bands", "Price closed above the upper band: unusually strong move vs the last 20 days.", "warning")
        elif b < 0:
            add("Bollinger Bands", "Price closed below the lower band: unusually weak move vs the last 20 days.", "warning")
    if i["from_52w_high"] is not None and i["from_52w_high"] > -0.03:
        add("52-week range", "Trading within 3% of its 52-week high.", "positive")
    elif i["from_52w_low"] is not None and i["from_52w_low"] < 0.03:
        add("52-week range", "Trading within 3% of its 52-week low.", "negative")
    if i["volume_ratio_20_50"] is not None and i["volume_ratio_20_50"] >= 1.5:
        add("Volume", f"Recent volume is {i['volume_ratio_20_50']:.1f}x its 50-day average: unusually active trading.", "neutral")
    return out


def _pct(value) -> str:
    return "n/a" if value is None else f"{value * 100:+.1f}%"


def summarize(trend: str, momentum: str, volatility: str, i: dict) -> str:
    """One-line description for agents and reports."""
    parts = [f"Trend: {trend}", f"momentum: {momentum} (RSI {i['rsi_14']:.0f})" if i["rsi_14"] is not None else f"momentum: {momentum}"]
    if i["macd_histogram"] is not None:
        parts.append("MACD " + ("above" if i["macd_histogram"] > 0 else "below") + " signal")
    parts.append(f"volatility: {volatility}")
    if i["from_52w_high"] is not None:
        parts.append(f"{_pct(i['from_52w_high'])} from 52-week high")
    if i["return_3m"] is not None:
        parts.append(f"3-month return {_pct(i['return_3m'])}")
    return "; ".join(parts) + "."


# ---------------------------------------------------------------------------
# Entry point
# ---------------------------------------------------------------------------

def get_technicals(ticker: str) -> dict:
    """Cached technicals for a ticker. Raises NotCovered / InsufficientHistory."""

    def load():
        frame, source = daily_history(ticker)
        result = compute_technicals(frame)
        result["ticker"] = ticker.upper()
        result["source"] = source
        return result

    try:
        return cache.cached(f"technicals:{ticker.upper()}", load, ttl=CACHE_SECONDS, stale_ttl=24 * 60 * 60)
    except (NotCovered, InsufficientHistory):
        raise
    except Exception as exc:
        logger.warning("Technical analysis failed | Ticker=%s | %s", ticker, exc)
        raise NotCovered(ticker) from exc
