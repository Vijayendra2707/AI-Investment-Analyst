"""
"Analyze my portfolio" handling for /chat.

Portfolio questions don't go through the company-research LangGraph: the
holdings come from the user's saved portfolio, metrics are computed
deterministically from live prices, and one LLM call interprets them.
"""

import json
import re
from concurrent.futures import ThreadPoolExecutor

from llms.llm import llm
from models.portfolio_analysis_model import PortfolioAnalysisOutput
from prompts.portfolio_prompt import portfolio_prompt
from services.library_service import portfolio_service
from tools.market_data import NotCovered, yahoo_snapshot
from utils.logger import logger
from utils.retry import invoke_with_retry

# "my portfolio", "my portofolio" (typo), "my holdings", "my positions", "my investments"
_PORTFOLIO_PATTERN = re.compile(
    r"\b(my|our)\s+(own\s+)?(port\w*|holdings?|positions?|investments?|stocks)\b",
    re.IGNORECASE,
)

# json_schema mode (as in the ResolverAgent): with tool calling, gpt-oss on Groq
# sometimes calls a non-existent "commentary" tool and the request fails.
portfolio_chain = portfolio_prompt | llm.with_structured_output(
    PortfolioAnalysisOutput,
    method="json_schema",
    strict=True,
)


def is_portfolio_query(query: str) -> bool:
    return bool(_PORTFOLIO_PATTERN.search(query or ""))


def _profile(ticker: str) -> dict:
    """Sector and risk fields for one holding (Yahoo Finance)."""
    try:
        snapshot = yahoo_snapshot(ticker)
    except NotCovered:
        return {}
    except Exception as exc:
        logger.warning("Portfolio profile failed | Ticker=%s | %s", ticker, exc)
        return {}
    return {
        "sector": snapshot.get("sector"),
        "industry": snapshot.get("industry"),
        "pe_ratio": snapshot.get("pe_ratio"),
        "beta": snapshot.get("beta"),
    }


def _round(value, digits=2):
    return round(value, digits) if isinstance(value, (int, float)) else None


def build_metrics(holdings: list[dict], totals: list[dict]) -> dict:
    """Per-currency weights, sector mix and concentration from valued holdings."""

    priced = [h for h in holdings if h.get("quote_status") == "ok" and h.get("currency")]

    with ThreadPoolExecutor(max_workers=min(8, max(1, len(priced)))) as pool:
        profiles = dict(zip([h["ticker"] for h in priced], pool.map(lambda h: _profile(h["ticker"]), priced)))

    groups = []

    for total in totals:
        currency = total["currency"]
        members = [h for h in priced if h["currency"] == currency]
        value = total["market_value"] or 0

        rows = []
        sectors: dict[str, float] = {}

        for h in sorted(members, key=lambda x: x["market_value"], reverse=True):
            weight = h["market_value"] / value * 100 if value else None
            profile = profiles.get(h["ticker"], {})
            sector = profile.get("sector") or "Unknown"
            sectors[sector] = sectors.get(sector, 0) + (weight or 0)

            rows.append({
                "ticker": h["ticker"],
                "name": h.get("company_name"),
                "sector": profile.get("sector"),
                "weight_pct": _round(weight, 1),
                "market_value": _round(h["market_value"]),
                "unrealized_pnl": _round(h["unrealized_pnl"]),
                "unrealized_pnl_pct": _round(h.get("unrealized_pnl_percentage"), 1),
                "day_change_pct": _round(h.get("change_percentage")),
                "pe_ratio": _round(profile.get("pe_ratio"), 1),
                "beta": _round(profile.get("beta")),
            })

        weights = [r["weight_pct"] / 100 for r in rows if r["weight_pct"] is not None]
        hhi = sum(w * w for w in weights)

        groups.append({
            "currency": currency,
            "holdings": len(rows),
            "market_value": _round(value),
            "cost_basis": _round(total["cost_basis"]),
            "unrealized_pnl": _round(total["unrealized_pnl"]),
            "unrealized_pnl_pct": _round(total.get("unrealized_pnl_percentage"), 1),
            "day_change_value": _round(total.get("day_change_value")),
            "largest_position_pct": rows[0]["weight_pct"] if rows else None,
            # 1/HHI: how many equally weighted positions this is equivalent to
            "effective_number_of_holdings": _round(1 / hhi, 1) if hhi else None,
            "sector_weights_pct": {k: _round(v, 1) for k, v in sorted(sectors.items(), key=lambda kv: -kv[1])},
            "positions": rows,
        })

    unpriced = [h["ticker"] for h in holdings if h not in priced]

    return {
        "total_holdings": len(holdings),
        "currencies": [g["currency"] for g in groups],
        "groups": groups,
        "unpriced_holdings": unpriced,
    }


def analyze_portfolio(user_id: str, query: str, on_task=None) -> dict:
    """Response payload for workflow 'portfolio'."""

    # Imported here to reuse the valuation logic without a circular import.
    from api.routers.portfolio import _totals, _value

    holdings = portfolio_service.list_holdings(user_id)

    if not holdings:
        return {
            "empty": True,
            "message": "Your portfolio is empty. Add stocks on the My Portfolio page, then ask again.",
        }

    report = on_task or (lambda *args: None)

    report("PortfolioMetrics", "start", None)
    with ThreadPoolExecutor(max_workers=min(8, len(holdings))) as pool:
        valued = list(pool.map(_value, holdings))

    metrics = build_metrics(valued, _totals(valued))
    report("PortfolioMetrics", "end", None)

    analysis = None
    analysis_error = None

    if metrics["groups"]:
        report("PortfolioAgent", "start", None)
        try:
            output = invoke_with_retry(
                portfolio_chain,
                {"query": query, "portfolio": json.dumps(metrics, indent=2)},
            )
            analysis = output.model_dump()
        except Exception:
            logger.exception("Portfolio analysis LLM call failed")
            analysis_error = "Portfolio analysis failed because of an LLM provider error. Retry in a minute."
        report("PortfolioAgent", "end", analysis_error)
    else:
        analysis_error = "No holding has a current price, so the portfolio can't be analyzed."

    return {
        "empty": False,
        "metrics": metrics,
        "analysis": analysis,
        "analysis_error": analysis_error,
    }
