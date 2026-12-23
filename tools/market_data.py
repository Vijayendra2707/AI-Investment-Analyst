"""
Market data with provider fallback.

Financial Modeling Prep is the primary source. When the current FMP plan
doesn't cover a ticker (402/403, e.g. most non-US listings) or the request
fails, Yahoo Finance (yfinance, already a project dependency) is used.
Every payload carries a `source` field so the UI can attribute data.
"""

import math
import re
from datetime import date

import requests
import yfinance as yf

from tools.finance_tool import FMPUnavailable, _get
from utils.cache import cache
from utils.logger import logger

FMP = "Financial Modeling Prep"
YAHOO = "Yahoo Finance"


class NotCovered(Exception):
    """No provider returned data for this ticker."""


_APIKEY = re.compile(r"(apikey|api_key|token)=[^&\s'\"]+", re.IGNORECASE)


def describe_error(exc: Exception) -> str:
    """Loggable error text. FMP errors embed the request URL, which contains the API key."""
    response = getattr(exc, "response", None)
    if isinstance(exc, requests.HTTPError) and response is not None:
        return f"HTTP {response.status_code}"
    return _APIKEY.sub(lambda m: f"{m.group(1)}=<redacted>", f"{type(exc).__name__}: {exc}")


def is_plan_error(exc: Exception) -> bool:
    response = getattr(exc, "response", None)
    return isinstance(exc, requests.HTTPError) and response is not None and response.status_code in (401, 402, 403)


def _num(value):
    """Finite float or None (yfinance returns NaN for missing values)."""
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    return number if math.isfinite(number) else None


def _first(data) -> dict:
    if isinstance(data, list) and data:
        return data[0]
    return data if isinstance(data, dict) else {}


# ----------------------------------
# Quotes
# ----------------------------------

def _fmp_quote(ticker: str) -> dict:
    row = _first(_get("quote", {"symbol": ticker}))
    if not row:
        raise NotCovered(ticker)
    return {
        "name": row.get("name"),
        "price": row.get("price"),
        "change": row.get("change"),
        "change_percentage": row.get("changePercentage"),
        "day_low": row.get("dayLow"),
        "day_high": row.get("dayHigh"),
        "year_low": row.get("yearLow"),
        "year_high": row.get("yearHigh"),
        "market_cap": row.get("marketCap"),
        "volume": row.get("volume"),
        "currency": None,
        "source": FMP,
    }


def _yahoo_quote(ticker: str) -> dict:
    info = yf.Ticker(ticker).fast_info
    price = _num(info.get("lastPrice"))
    if price is None:
        raise NotCovered(ticker)
    previous = _num(info.get("previousClose"))
    change = price - previous if previous else None
    return {
        "name": None,
        "price": price,
        "change": change,
        "change_percentage": (change / previous * 100) if change is not None and previous else None,
        "day_low": _num(info.get("dayLow")),
        "day_high": _num(info.get("dayHigh")),
        "year_low": _num(info.get("yearLow")),
        "year_high": _num(info.get("yearHigh")),
        "market_cap": _num(info.get("marketCap")),
        "volume": _num(info.get("lastVolume")),
        "currency": info.get("currency"),
        "source": YAHOO,
    }


def get_quote(ticker: str) -> dict:
    """Latest quote; raises NotCovered when no provider has the ticker."""

    try:
        return _fmp_quote(ticker)
    except Exception as exc:
        if not (is_plan_error(exc) or isinstance(exc, (NotCovered, FMPUnavailable))):
            logger.warning("FMP quote failed | Ticker=%s | %s", ticker, describe_error(exc))

    try:
        return _cached_yahoo("quote", ticker, lambda: _yahoo_quote(ticker), ttl=60)
    except NotCovered:
        raise
    except Exception as exc:
        logger.info("Yahoo quote unavailable | Ticker=%s | %s", ticker, exc)
        raise NotCovered(ticker)


# ----------------------------------
# Snapshot (profile + fundamentals)
# ----------------------------------

_STALE = 7 * 24 * 60 * 60
_NOT_COVERED_TTL = 6 * 60 * 60
_NOT_COVERED = {"__not_covered__": True}


def _cached_yahoo(kind: str, key: str, loader, ttl: int):
    """Shared-cache wrapper for Yahoo calls; also remembers tickers Yahoo doesn't know."""

    cache_key = f"yahoo-{kind}:{key}"

    def load():
        try:
            return loader()
        except NotCovered:
            return _NOT_COVERED

    value = cache.cached(cache_key, load, ttl=ttl, stale_ttl=_STALE)

    if value == _NOT_COVERED:
        # Re-cache with the shorter TTL so new listings are picked up later.
        cache.set(cache_key, _NOT_COVERED, _NOT_COVERED_TTL)
        raise NotCovered(key)

    return value


def yahoo_snapshot(ticker: str) -> dict:
    return _cached_yahoo("snapshot", ticker.upper(), lambda: _yahoo_snapshot(ticker), ttl=15 * 60)


def _yahoo_snapshot(ticker: str) -> dict:
    info = yf.Ticker(ticker).info or {}
    price = _num(info.get("currentPrice")) or _num(info.get("regularMarketPrice"))

    if price is None and not info.get("longName"):
        raise NotCovered(ticker)

    previous = _num(info.get("regularMarketPreviousClose")) or _num(info.get("previousClose"))
    change = price - previous if price is not None and previous else None

    return {
        "ticker": ticker.upper(),
        "company_name": info.get("longName") or info.get("shortName"),
        "exchange": info.get("exchange"),
        "exchange_full_name": info.get("fullExchangeName"),
        "currency": info.get("currency"),
        "sector": info.get("sector"),
        "industry": info.get("industry"),
        "website": info.get("website"),
        "image": None,
        "description": info.get("longBusinessSummary"),
        "price": price,
        "change": change,
        "change_percentage": (change / previous * 100) if change is not None and previous else None,
        "volume": _num(info.get("volume")),
        "average_volume": _num(info.get("averageVolume")),
        "market_cap": _num(info.get("marketCap")),
        "beta": _num(info.get("beta")),
        "low_52w": _num(info.get("fiftyTwoWeekLow")),
        "high_52w": _num(info.get("fiftyTwoWeekHigh")),
        "last_dividend": _num(info.get("lastDividendValue")),
        # Yahoo reports trailing-twelve-month figures, not a fiscal year
        "fiscal_year": None,
        "period_end": None,
        "revenue": _num(info.get("totalRevenue")),
        "gross_profit": _num(info.get("grossProfits")),
        "operating_income": None,
        "net_income": _num(info.get("netIncomeToCommon")),
        "eps": _num(info.get("trailingEps")),
        "eps_diluted": None,
        "pe_ratio": _num(info.get("trailingPE")),
        "price_to_book": _num(info.get("priceToBook")),
        "price_to_sales": _num(info.get("priceToSalesTrailing12Months")),
        "gross_margin": _num(info.get("grossMargins")),
        "operating_margin": _num(info.get("operatingMargins")),
        "net_margin": _num(info.get("profitMargins")),
        # Yahoo reports debt/equity as a percentage
        "debt_to_equity": (_num(info.get("debtToEquity")) / 100) if _num(info.get("debtToEquity")) is not None else None,
        "current_ratio": _num(info.get("currentRatio")),
        "roe": _num(info.get("returnOnEquity")),
        "source": YAHOO,
        "as_of": date.today().isoformat(),
        "fundamentals_period": "TTM",
    }


# ----------------------------------
# Price history
# ----------------------------------

def yahoo_history(ticker: str, start: date) -> list[dict]:
    return _cached_yahoo(
        "history", f"{ticker.upper()}:{start.isoformat()}", lambda: _yahoo_history(ticker, start), ttl=60 * 60
    )


def _yahoo_history(ticker: str, start: date) -> list[dict]:
    frame = yf.Ticker(ticker).history(start=start.isoformat(), interval="1d", auto_adjust=False)

    if frame is None or frame.empty:
        raise NotCovered(ticker)

    points = []
    for index, row in frame.iterrows():
        close = _num(row.get("Close"))
        if close is None:
            continue
        points.append({
            "date": index.date().isoformat(),
            "open": _num(row.get("Open")),
            "high": _num(row.get("High")),
            "low": _num(row.get("Low")),
            "close": close,
            "volume": _num(row.get("Volume")),
        })

    return points
