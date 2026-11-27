"""
TechnicalAgent: deterministic technical analysis (no LLM).

Computes trend, momentum and volatility indicators from daily prices for each
listed company and stores a compact summary for the risk, recommendation and
report agents. Chart series are served separately by /market/{ticker}/technicals.
"""

from tools.market_data import NotCovered
from tools.technical_analysis import InsufficientHistory, get_technicals
from utils.logger import logger

COMPACT_INDICATORS = [
    "price", "sma_50", "sma_200", "price_vs_sma_50", "price_vs_sma_200", "rsi_14", "macd_histogram",
    "macd_recent_crossover", "bollinger_percent_b", "atr_percent", "volatility_20d", "volatility_typical_1y",
    "return_1m", "return_3m", "return_6m", "from_52w_high", "from_52w_low", "support_60d", "resistance_60d",
]


def technical_summary(ticker: str) -> dict:
    """Compact technical view for agents, or {"summary": reason} when unavailable."""
    try:
        result = get_technicals(ticker)
    except InsufficientHistory as exc:
        return {"available": False, "summary": f"Technical analysis unavailable: {exc}."}
    except NotCovered:
        return {"available": False, "summary": "Technical analysis unavailable: no price history from the data providers."}
    except Exception:
        logger.exception("Technical analysis failed | Ticker=%s", ticker)
        return {"available": False, "summary": "Technical analysis unavailable because of a data error."}

    return {
        "available": True,
        "as_of": result["as_of"],
        "source": result["source"],
        "trend": result["trend"],
        "momentum": result["momentum"],
        "volatility": result["volatility"],
        "summary": result["summary"],
        "indicators": {k: result["indicators"].get(k) for k in COMPACT_INDICATORS},
        "signals": result["signals"],
    }


def technical_agent(state):
    results = {}
    for company in state["companies"]:
        if not company.is_public or not company.ticker:
            results[company.key] = {"available": False, "summary": "Technical analysis unavailable: company is not publicly listed."}
            continue
        results[company.key] = technical_summary(company.ticker)
    return {"technicals": results}
