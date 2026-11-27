"""
Read-only market data endpoints backed by Financial Modeling Prep.

These expose the raw market data the FinanceAgent already uses, so the
frontend can render metrics and price charts without re-running agents.
"""

import re
import time
from datetime import date, timedelta

from fastapi import APIRouter, Depends, Query

from api.responses import error_response, success_response
from api.routers.auth import get_current_user
from tools.company_resolver import search_company_groups
from tools.finance_tool import _get
from tools.finance_tool import FMPUnavailable
from tools.market_data import NotCovered, describe_error, yahoo_history, yahoo_snapshot
from utils.logger import logger

router = APIRouter(
    prefix="/market",
    tags=["Market"],
    dependencies=[Depends(get_current_user)],
)

TICKER_PATTERN = re.compile(r"^[A-Za-z0-9.\-^]{1,15}$")

RANGE_DAYS = {
    "1M": 31,
    "3M": 92,
    "6M": 183,
    "1Y": 366,
    "5Y": 365 * 5 + 2,
}


NOT_COVERED = "No market data provider covers this ticker"


def _not_covered(exc: Exception) -> bool:
    """Expected provider gaps (plan doesn't cover the ticker, or quota cool-down): no warning needed."""
    if isinstance(exc, FMPUnavailable):
        return True
    response = getattr(exc, "response", None)
    return response is not None and response.status_code in (401, 402, 403, 429)


def _first(data) -> dict:
    if isinstance(data, list) and data:
        return data[0]
    return data if isinstance(data, dict) else {}


def _parse_range(value: str | None) -> tuple[float | None, float | None]:
    try:
        low, high = (value or "").split("-")
        return float(low), float(high)
    except ValueError:
        return None, None


_SEARCH_CACHE: dict[str, tuple[float, list[dict]]] = {}
_SEARCH_TTL_SECONDS = 600


@router.get("/search")
def search_companies(q: str = Query(min_length=2, max_length=80)):
    """Company name or ticker lookup, using the ResolverAgent's FMP search and scoring (no LLM)."""

    query = " ".join(q.split())
    key = query.lower()

    cached = _SEARCH_CACHE.get(key)
    if cached and time.time() - cached[0] < _SEARCH_TTL_SECONDS:
        return success_response(cached[1])

    try:
        groups = search_company_groups(query)
    except Exception:
        logger.exception("Company search failed | Query=%s", query)
        return error_response("Company search is unavailable", 502)

    results = [
        {
            "ticker": c["ticker"],
            "company_name": c["company_name"],
            "exchange": c["exchange"],
            "exchange_full_name": c.get("exchange_full_name"),
            "currency": c.get("currency"),
            "listings": c.get("listings", 1),
        }
        for c in groups
    ]

    if len(_SEARCH_CACHE) > 500:
        _SEARCH_CACHE.clear()
    _SEARCH_CACHE[key] = (time.time(), results)

    return success_response(results)


@router.get("/{ticker}/snapshot")
def snapshot(ticker: str):

    if not TICKER_PATTERN.match(ticker):
        return error_response("Invalid ticker", 400)

    try:
        profile = _first(_get("profile", {"symbol": ticker}))
    except Exception as exc:
        if not _not_covered(exc):
            logger.warning("FMP profile failed | Ticker=%s | %s", ticker, describe_error(exc))
        profile = {}

    if not profile:
        # FMP plan doesn't cover this listing (or has no data): try Yahoo Finance.
        try:
            return success_response(yahoo_snapshot(ticker))
        except NotCovered:
            return error_response("No market data found for this ticker", 404)
        except Exception:
            logger.exception("Yahoo snapshot failed | Ticker=%s", ticker)
            return error_response("Market data provider unavailable", 502)

    try:
        income = _first(_get("income-statement", {"symbol": ticker, "limit": 1}))
    except Exception:
        income = {}

    try:
        ratios = _first(_get("ratios", {"symbol": ticker, "limit": 1}))
    except Exception:
        ratios = {}

    low_52w, high_52w = _parse_range(profile.get("range"))
    last_dividend = profile.get("lastDividend")

    return success_response({
        "ticker": profile.get("symbol") or ticker.upper(),
        "company_name": profile.get("companyName"),
        "exchange": profile.get("exchange"),
        "exchange_full_name": profile.get("exchangeFullName"),
        "currency": profile.get("currency"),
        "sector": profile.get("sector"),
        "industry": profile.get("industry"),
        "website": profile.get("website"),
        "image": profile.get("image"),
        "description": profile.get("description"),

        "price": profile.get("price"),
        "change": profile.get("change"),
        "change_percentage": profile.get("changePercentage"),
        "volume": profile.get("volume"),
        "average_volume": profile.get("averageVolume"),
        "market_cap": profile.get("marketCap") or profile.get("mktCap"),
        "beta": profile.get("beta"),
        "low_52w": low_52w,
        "high_52w": high_52w,
        "last_dividend": last_dividend,

        "fiscal_year": income.get("fiscalYear") or income.get("calendarYear"),
        "period_end": income.get("date"),
        "revenue": income.get("revenue"),
        "gross_profit": income.get("grossProfit"),
        "operating_income": income.get("operatingIncome"),
        "net_income": income.get("netIncome"),
        "eps": income.get("eps"),
        "eps_diluted": income.get("epsDiluted") or income.get("epsdiluted"),

        "pe_ratio": ratios.get("priceToEarningsRatio") or ratios.get("priceEarningsRatio"),
        "price_to_book": ratios.get("priceToBookRatio"),
        "price_to_sales": ratios.get("priceToSalesRatio"),
        "gross_margin": ratios.get("grossProfitMargin"),
        "operating_margin": ratios.get("operatingProfitMargin"),
        "net_margin": ratios.get("netProfitMargin"),
        "debt_to_equity": ratios.get("debtToEquityRatio") or ratios.get("debtEquityRatio"),
        "current_ratio": ratios.get("currentRatio"),
        "roe": ratios.get("returnOnEquity"),

        "source": "Financial Modeling Prep",
        "as_of": date.today().isoformat(),
        "fundamentals_period": "FY",
    })


@router.get("/{ticker}/history")
def history(
    ticker: str,
    range: str = Query("1Y", pattern="^(1M|3M|6M|1Y|5Y)$"),
):

    if not TICKER_PATTERN.match(ticker):
        return error_response("Invalid ticker", 400)

    start = date.today() - timedelta(days=RANGE_DAYS[range])

    try:
        data = _get(
            "historical-price-eod/full",
            {"symbol": ticker, "from": start.isoformat()},
        )
    except Exception as exc:
        if not _not_covered(exc):
            logger.warning("FMP history failed | Ticker=%s | %s", ticker, describe_error(exc))
        try:
            points = yahoo_history(ticker, start)
        except NotCovered:
            return error_response(NOT_COVERED, 404)
        except Exception:
            logger.exception("Yahoo history failed | Ticker=%s", ticker)
            return error_response("Market data provider unavailable", 502)
        return success_response({
            "ticker": ticker.upper(),
            "range": range,
            "points": points,
            "source": "Yahoo Finance",
        })

    rows = data if isinstance(data, list) else data.get("historical", []) if isinstance(data, dict) else []

    points = [
        {
            "date": row.get("date"),
            "open": row.get("open"),
            "high": row.get("high"),
            "low": row.get("low"),
            "close": row.get("close"),
            "volume": row.get("volume"),
        }
        for row in rows
        if row.get("date") and row.get("close") is not None
    ]

    points.sort(key=lambda row: row["date"])

    return success_response({
        "ticker": ticker.upper(),
        "range": range,
        "points": points,
        "source": "Financial Modeling Prep",
    })


@router.get("/{ticker}/technicals")
def technicals(ticker: str):
    """Trend, momentum and volatility indicators from daily prices (cached 15 minutes)."""

    if not TICKER_PATTERN.match(ticker):
        return error_response("Invalid ticker", 400)

    from tools.technical_analysis import InsufficientHistory, get_technicals

    try:
        return success_response(get_technicals(ticker))
    except InsufficientHistory as exc:
        return error_response(f"Not enough price history for technical analysis ({exc})", 422)
    except NotCovered:
        return error_response(NOT_COVERED, 404)
