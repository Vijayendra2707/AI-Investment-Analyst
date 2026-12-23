import requests

from config.settings import settings
from utils.cache import MISS, cache
from utils.logger import logger

API_KEY = settings.FMP_API_KEY
BASE_URL = "https://financialmodelingprep.com/stable"

if not API_KEY:
    raise ValueError("FMP_API_KEY not found in environment variables.")


# Seconds each FMP endpoint's data stays fresh in the shared cache.
_FMP_TTL = {
    "quote": 60,
    "profile": 60 * 60,
    "income-statement": 24 * 60 * 60,
    "ratios": 24 * 60 * 60,
    "historical-price-eod/full": 60 * 60,
    "search-name": 24 * 60 * 60,
    "search-symbol": 24 * 60 * 60,
}
# Old data may be served for this long if FMP fails.
_FMP_STALE = 7 * 24 * 60 * 60
# Plan-not-covered answers (402/403) are remembered so they aren't retried.
_PLAN_ERROR_TTL = 24 * 60 * 60
# After a 429 (daily quota used up), skip FMP entirely for this long.
FMP_COOLDOWN_SECONDS = 30 * 60

_BREAKER_KEY = "fmp:quota-exhausted"


class FMPUnavailable(Exception):
    """FMP is in cool-down after hitting its rate limit/quota."""


def fmp_available() -> bool:
    return cache.get(_BREAKER_KEY) is MISS


def open_fmp_breaker(reason: str) -> None:
    if fmp_available():
        logger.warning("FMP disabled for %s min | %s", FMP_COOLDOWN_SECONDS // 60, reason)
    cache.set(_BREAKER_KEY, reason, FMP_COOLDOWN_SECONDS)


def _http_error(status: int, endpoint: str) -> requests.HTTPError:
    response = requests.Response()
    response.status_code = status
    return requests.HTTPError(f"FMP {endpoint} returned {status}", response=response)


def _fetch(endpoint: str, params: dict) -> list | dict:
    if not fmp_available():
        raise FMPUnavailable("FMP quota cool-down")

    response = requests.get(
        f"{BASE_URL}/{endpoint}",
        params={**params, "apikey": API_KEY},
        timeout=10,
    )

    if response.status_code == 429:
        open_fmp_breaker(f"{endpoint} returned 429")
        raise _http_error(429, endpoint)

    if response.status_code in (401, 402, 403):
        cache.set(_plan_key(endpoint, params), response.status_code, _PLAN_ERROR_TTL)
        raise _http_error(response.status_code, endpoint)

    if response.status_code != 200:
        raise _http_error(response.status_code, endpoint)

    return response.json()


def _cache_key(endpoint: str, params: dict) -> str:
    return "fmp:" + endpoint + "?" + "&".join(f"{k}={params[k]}" for k in sorted(params))


def _plan_key(endpoint: str, params: dict) -> str:
    return "fmp-plan:" + _cache_key(endpoint, params)


def _get(endpoint: str, params: dict | None = None) -> list | dict:
    """
    Cached GET to Financial Modeling Prep.

    Fresh results come from the shared cache; on failure, a stale copy (up
    to 7 days old) is returned when available. A 429 opens a 30-minute
    circuit breaker so callers fall back to Yahoo Finance without spending
    more requests.
    """

    params = dict(params or {})

    plan_error = cache.get(_plan_key(endpoint, params))
    if plan_error is not MISS:
        raise _http_error(int(plan_error), endpoint)

    return cache.cached(
        _cache_key(endpoint, params),
        lambda: _fetch(endpoint, params),
        ttl=_FMP_TTL.get(endpoint, 60 * 60),
        stale_ttl=_FMP_STALE,
    )


def get_company_profile(ticker: str) -> dict:
    data = _get(
        "profile",
        {
            "symbol": ticker
        }
    )

    return data[0] if data else {}


def get_income_statement(ticker: str) -> dict:
    data = _get(
        "income-statement",
        {
            "symbol": ticker,
            "limit": 1
        }
    )

    return data[0] if data else {}


def get_ratios(ticker: str) -> dict:
    data = _get(
        "ratios",
        {
            "symbol": ticker,
            "limit": 1
        }
    )

    return data[0] if data else {}


def get_financial_data(ticker: str) -> dict:
    """
    Fetch and combine financial information for a company.
    """

    try:
        profile = get_company_profile(ticker)
    except Exception:
        profile = {}

    try:
        income = get_income_statement(ticker)
    except Exception:
        income = {}

    try:
        ratios = get_ratios(ticker)
    except Exception:
        ratios = {}

    data = {
        "company": profile.get("companyName"),
        "sector": profile.get("sector"),
        "industry": profile.get("industry"),

        "price": profile.get("price"),

        "market_cap": (
            profile.get("mktCap")
            or profile.get("marketCap")
        ),

        "revenue": income.get("revenue"),
        "net_income": income.get("netIncome"),
        "eps": income.get("eps"),

        # FMP's stable API names this field priceToEarningsRatio
        "pe_ratio": ratios.get("priceToEarningsRatio") or ratios.get("priceEarningsRatio"),
        "roe": ratios.get("returnOnEquity"),
    }

    return _fill_from_yahoo(ticker, data)


# Yahoo Finance fields used when FMP has no value (quota exhausted, plan
# doesn't cover the listing, or the field is missing).
_YAHOO_FIELDS = {
    "company": "company_name",
    "sector": "sector",
    "industry": "industry",
    "price": "price",
    "market_cap": "market_cap",
    "revenue": "revenue",
    "net_income": "net_income",
    "eps": "eps",
    "pe_ratio": "pe_ratio",
    "roe": "roe",
}


def _fill_from_yahoo(ticker: str, data: dict) -> dict:
    missing = [key for key in _YAHOO_FIELDS if data.get(key) is None]

    if not missing:
        data["data_source"] = "Financial Modeling Prep (latest fiscal year)"
        return data

    # Imported lazily: tools.market_data imports this module.
    from tools.market_data import NotCovered, yahoo_snapshot

    try:
        snapshot = yahoo_snapshot(ticker)
    except NotCovered:
        if all(data.get(key) is None for key in _YAHOO_FIELDS):
            # Nothing from either provider: FinanceAgent reports the data as unavailable.
            return {}
        data["data_source"] = "Financial Modeling Prep (partial; no fallback data found)"
        return data
    except Exception as exc:
        logger.warning("Yahoo fallback failed | Ticker=%s | %s", ticker, exc)
        data["data_source"] = "Financial Modeling Prep (partial)"
        return data

    filled = []
    for key in missing:
        value = snapshot.get(_YAHOO_FIELDS[key])
        if value is not None:
            data[key] = value
            filled.append(key)

    if len(filled) == len(_YAHOO_FIELDS):
        data["data_source"] = "Yahoo Finance (trailing twelve months)"
    elif filled:
        data["data_source"] = (
            "Financial Modeling Prep (latest fiscal year); "
            f"Yahoo Finance trailing twelve months for: {', '.join(filled)}"
        )
    else:
        data["data_source"] = "Financial Modeling Prep (partial)"

    logger.info("Finance data | Ticker=%s | Source=%s", ticker, data["data_source"])

    return data
