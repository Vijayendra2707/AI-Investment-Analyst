import os
import requests
from config.settings import settings
from utils.logger import logger

API_KEY = settings.FMP_API_KEY
BASE_URL = "https://financialmodelingprep.com/stable"

if not API_KEY:
    raise ValueError("FMP_API_KEY not found in environment variables.")


def _get(endpoint: str, params: dict | None = None) -> list | dict:
    """
    Generic helper for making requests to Financial Modeling Prep.
    """

    if params is None:
        params = {}

    params["apikey"] = API_KEY

    response = requests.get(
        f"{BASE_URL}/{endpoint}",
        params=params,
        timeout=10,
    )

    response.raise_for_status()

    return response.json()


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
