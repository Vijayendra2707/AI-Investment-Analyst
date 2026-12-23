import re

from models.workflow import Workflow


NEWS_KEYWORDS = [
    "news",
    "headline",
    "headlines",
    "latest",
    "recent",
    "update",
    "updates",
]

FINANCE_KEYWORDS = [
    "financial",
    "financials",
    "finance",
    "revenue",
    "profit",
    "income",
    "earnings",
    "eps",
    "pe",
    "p/e",
    "roe",
    "valuation",
]

FINANCE_PHRASES = [
    "balance sheet",
    "cash flow",
    "market cap",
]

COMPARISON_KEYWORDS = [
    "compare",
    "comparison",
    "versus",
    "vs",
    "against",
]

INVESTMENT_KEYWORDS = [
    "analyze",
    "analyse",
    "analysis",
    "evaluate",
    "assessment",
    "review",
    "invest",
    "investment",
    "recommend",
    "recommendation",
    "risk",
    "swot",
    "overview",
]


def detect_workflow(query: str) -> Workflow | None:

    q = query.lower()

    # Split query into words
    words = set(re.findall(r"\b[\w/]+\b", q))

    has_news = any(keyword in words for keyword in NEWS_KEYWORDS)

    has_finance = (
        any(keyword in words for keyword in FINANCE_KEYWORDS)
        or any(phrase in q for phrase in FINANCE_PHRASES)
    )

    has_comparison = any(
        keyword in words
        for keyword in COMPARISON_KEYWORDS
    )

    has_investment = any(
        keyword in words
        for keyword in INVESTMENT_KEYWORDS
    )

    if has_comparison:
        return Workflow.COMPARISON

    if has_news and has_finance:
        return Workflow.NEWS_FINANCE

    if has_news:
        return Workflow.NEWS

    if has_finance:
        return Workflow.FINANCE

    if has_investment:
        return Workflow.INVESTMENT

    return None