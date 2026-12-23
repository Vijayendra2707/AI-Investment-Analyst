import re

import requests
import yfinance as yf

from config.settings import settings
from tools.finance_tool import _get as _fmp_get


def describe_error(exc):
    from tools.market_data import describe_error as _describe
    return _describe(exc)


from utils.cache import cache
from utils.logger import logger

from tools.resolver_utils import is_valid_company, score_candidate


API_KEY = settings.FMP_API_KEY
BASE_URL = "https://financialmodelingprep.com/stable"

def search_by_symbol(query: str):

    # Cached, and skipped while FMP is in quota cool-down; callers fall back to Yahoo.
    try:
        return _fmp_get("search-symbol", {"query": query})
    except Exception as exc:
        logger.warning("FMP search-symbol failed | Query=%s | %s", query, describe_error(exc))
        return []

def search_by_name(query: str):

    # Cached, and skipped while FMP is in quota cool-down; callers fall back to Yahoo.
    try:
        return _fmp_get("search-name", {"query": query})
    except Exception as exc:
        logger.warning("FMP search-name failed | Query=%s | %s", query, describe_error(exc))
        return []

def normalize_company(company):

    exchange = (
        company.get("exchangeShortName")
        or company.get("exchange")
        or company.get("stockExchange")
        or "Unknown"
    )
     
    return {

        "ticker": company.get("symbol"),

        "company_name": company.get("name"),

        "exchange": exchange
    }
def search_companies(query: str):

    symbol_results = search_by_symbol(query)

    name_results = search_by_name(query)

    if not symbol_results and not name_results:
        # FMP unavailable (e.g. quota exhausted) or no match: use Yahoo Finance search.
        name_results = yahoo_search(query)

    merged = []

    for company in symbol_results:

        merged.append(
            normalize_company(company)
        )

    for company in name_results:

        merged.append(
            normalize_company(company)
        )

        merged = remove_duplicates(merged)

        merged = [

        company

        for company in merged

        if is_valid_company(company)

    ]

    # ------------------------
    # Score every company
    # ------------------------

    for company in merged:

        company["score"] = score_candidate(

            company,

            query

        )

    # ------------------------
    # Highest score first
    # ------------------------

    merged.sort(

        key=lambda x: x["score"],

        reverse=True

    )

    # ------------------------
    # Keep only Top 5
    # ------------------------

    return merged[:5]

def remove_duplicates(companies):

    seen = set()

    unique = []

    for company in companies:

        ticker = company["ticker"]

        if ticker in seen:

            continue

        seen.add(ticker)

        unique.append(company)

    return unique

# ----------------------------------
# Yahoo Finance search (fallback / typeahead)
# ----------------------------------

# Yahoo exchange display names -> the short codes used in EXCHANGE_PRIORITY
_YAHOO_EXCHANGES = {
    "NASDAQ": "NASDAQ",
    "NYSE": "NYSE",
    "NYSEArca": "NYSE",
    "NYSE American": "NYSE",
    "NSE": "NSE",
    "Bombay": "BSE",
    "BSE": "BSE",
    "LSE": "LSE",
    "London": "LSE",
    "XETRA": "XETRA",
    "Frankfurt": "FRA",
    "Tokyo": "JPX",
    "HKSE": "HKSE",
}

_SUFFIX_CURRENCY = {
    ".NS": "INR", ".BO": "INR", ".L": "GBP", ".TO": "CAD", ".V": "CAD",
    ".DE": "EUR", ".F": "EUR", ".PA": "EUR", ".MI": "EUR", ".AS": "EUR", ".MC": "EUR",
    ".T": "JPY", ".HK": "HKD", ".AX": "AUD", ".SW": "CHF", ".KS": "KRW", ".SS": "CNY", ".SZ": "CNY",
}


def _currency_for(symbol: str, exchange: str) -> str | None:
    for suffix, currency in _SUFFIX_CURRENCY.items():
        if symbol.upper().endswith(suffix):
            return currency
    if "." not in symbol and exchange in ("NASDAQ", "NYSE"):
        return "USD"
    return None


def yahoo_search(query: str, limit: int = 10) -> list[dict]:
    """Equity matches from Yahoo Finance, in FMP's result shape. Relevance-ranked by Yahoo."""

    def load():
        return yf.Search(query, max_results=limit, news_count=0).quotes or []

    try:
        quotes = cache.cached(f"yahoo-search:{limit}:{query.strip().lower()}", load, ttl=24 * 60 * 60, stale_ttl=7 * 24 * 60 * 60)
    except Exception as exc:
        logger.warning("Yahoo search failed | Query=%s | %s", query, exc)
        return []

    results = []

    for quote in quotes:
        if quote.get("quoteType") != "EQUITY" or not quote.get("symbol"):
            continue

        display = quote.get("exchDisp") or quote.get("exchange") or "Unknown"
        exchange = _YAHOO_EXCHANGES.get(display, display)
        name = " ".join((quote.get("longname") or quote.get("shortname") or "").split())

        results.append({
            "symbol": quote["symbol"],
            "name": name or quote["symbol"],
            "exchange": exchange,
            "exchangeFullName": display,
            "currency": _currency_for(quote["symbol"], exchange),
        })

    return results


# Leveraged / tracker products that is_valid_company doesn't catch
_PRODUCT_PATTERN = re.compile(
    r"\b(LEVERAGE|LEVERAGED|TRACKER|ETC|ETP|ETN|WARRANTS?|[-+]?\d+X)\b|GRANITESHARES",
    re.IGNORECASE,
)


def search_company_groups(query: str, limit: int = 8) -> list[dict]:
    """
    Candidate companies for a free-text name, one entry per company.

    Listings of the same company on several exchanges are collapsed into the
    best-scoring one (same scoring as search_companies), so different
    companies with similar names aren't crowded out by duplicate listings.
    """

    # Yahoo first: relevance-ranked, understands brand names ("google" -> Alphabet)
    # and doesn't spend the limited daily FMP quota on every keystroke.
    raw = yahoo_search(query)
    from_yahoo = bool(raw)

    if not raw:
        raw = search_by_symbol(query) + search_by_name(query)

    groups: dict[str, dict] = {}

    for item in raw:

        company = normalize_company(item)

        if not company["ticker"] or not company["company_name"]:
            continue

        if not is_valid_company(company) or _PRODUCT_PATTERN.search(company["company_name"]):
            continue

        company["currency"] = item.get("currency")
        company["exchange_full_name"] = item.get("exchangeFullName")
        company["score"] = score_candidate(company, query)

        key = _name_key(company["company_name"])
        best = groups.get(key)

        if best is None:
            company["listings"] = 1
            groups[key] = company
            continue

        best["listings"] += 1

        # Yahoo lists the primary listing first; for FMP, higher score wins and
        # ties prefer the plain (shorter) symbol, e.g. RELI over RELIW.
        if not from_yahoo and (company["score"], -len(company["ticker"])) > (best["score"], -len(best["ticker"])):
            company["listings"] = best["listings"]
            groups[key] = company

    ranked = list(groups.values())

    if not from_yahoo:
        ranked.sort(key=lambda c: c["score"], reverse=True)

    return ranked[:limit]


_NAME_SUFFIXES = {"inc", "incorporated", "plc", "ltd", "limited", "corp", "corporation", "co", "company", "sa", "ag", "nv", "r", "the"}


def _name_key(name: str) -> str:
    """Normalized company name, so 'Accenture plc' and 'ACCENTURE PLC   R' group together."""
    words = re.findall(r"[a-z0-9]+", name.lower())
    core = [w for w in words if w not in _NAME_SUFFIXES]
    return " ".join(core or words)
