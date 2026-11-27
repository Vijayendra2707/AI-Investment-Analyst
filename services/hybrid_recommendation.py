"""
Hybrid recommendation: fundamental research view + eligible ML ranking evidence.

1. The RecommendationAgent's existing LLM call produces the fundamental view
   (from news, financials and risk) including the investment horizon.
2. Code selects ML evidence: only Validated/Promising horizons that match that
   investment horizon and aren't stale (services.ml_signals). Agreement is
   computed in code from the research call and the evidence's rank bucket.
3. One LLM call writes the hybrid thesis from the research view and ONLY the
   eligible matched evidence. If no ML evidence is eligible, that call is
   skipped and the research view stands, labelled "Unavailable".

There's no weighted formula and no numeric confidence.
"""

import json
from datetime import date

from llms.llm import llm
from models.hybrid_model import HybridSynthesisOutput
from prompts.hybrid_prompt import hybrid_prompt
from services.ml_signals import LIMITATIONS, agreement, match_evidence, ml_outlook, stock_evidence
from utils.logger import logger
from utils.retry import invoke_with_retry

# json_schema mode avoids gpt-oss's occasional invalid tool calls on Groq.
hybrid_chain = hybrid_prompt | llm.with_structured_output(HybridSynthesisOutput, method="json_schema", strict=True)

VALID_OUTLOOKS = {"BUY", "HOLD", "SELL"}
UNIVERSE = {"US": "70 US large-cap stocks", "IN": "33 Indian large-cap stocks"}


def _public(entry: dict) -> dict:
    """Evidence fields exposed to the LLM and the frontend."""
    keys = ["horizon", "percentile", "rank", "universe_size", "status", "status_label", "emphasis",
            "selected_model", "holdout_ic", "holdout_ic_95ci", "walk_forward_ics", "holdout_independent_periods"]
    return {k: entry.get(k) for k in keys}


def _ml_summary(outlook: str, used: list[dict]) -> str:
    if outlook == "unavailable" or not used:
        return "No eligible ML evidence for this horizon."
    parts = []
    for h in used:
        weight = "validated model" if h["emphasis"] == "primary" else "promising model, lower weight"
        parts.append(f"{h['horizon']}: ranked {h['rank']} of {h['universe_size']} in its market "
                     f"({h['percentile']:.0f}th percentile, {h['signal']}; {weight})")
    return f"ML outlook {outlook}. " + "; ".join(parts) + "."


def _technical_line(technical: dict | None) -> str:
    if not technical:
        return "Not available"
    return technical.get("summary") or "Not available"


def build_hybrid(company, fundamental: dict, predictions: dict | None = None, today: date | None = None,
                 technical: dict | None = None) -> dict:
    """
    Hybrid block for one company. `fundamental` is the RecommendationOutput dict.
    Never raises: any ML or LLM problem falls back to the research view.
    """
    investment_horizon = fundamental.get("investment_horizon")
    research_view = str(fundamental.get("recommendation", "")).upper()
    ticker = company.ticker if company.is_public else None

    evidence = stock_evidence(ticker, predictions=predictions, today=today)
    used, excluded = match_evidence(evidence, investment_horizon) if evidence["available"] else ([], [])
    outlook = ml_outlook(used)
    agreed = agreement(research_view, outlook)

    hybrid = {
        "outlook": research_view if research_view in VALID_OUTLOOKS else "HOLD",
        "investment_horizon": investment_horizon,
        "fundamental_outlook": {
            "recommendation": research_view,
            "summary": fundamental.get("summary"),
            "reasons": fundamental.get("reasons", []),
        },
        "ml_outlook": {
            "outlook": outlook,
            "summary": _ml_summary(outlook, used) if evidence["available"] else evidence["reason"],
            "available": evidence["available"],
            "as_of": evidence.get("as_of"),
            "stale": evidence.get("stale", False),
            "market": evidence.get("market"),
        },
        "agreement": agreed,
        "thesis": fundamental.get("summary"),
        "reasoning": "No eligible ML evidence for this horizon, so the outlook rests on the fundamental research view."
        if outlook == "unavailable" else "",
        "disagreement_explanation": "",
        "key_risks": list(fundamental.get("concerns", [])),
        "ml_evidence_used": [_public(h) | {"signal": h["signal"]} for h in used],
        "ml_evidence_excluded": [_public(h) | {"reason": h["reason"]} for h in excluded],
        "model_limitations": LIMITATIONS if evidence["available"] else [],
        "technical_analysis": _technical_line(technical),
        "synthesis": "skipped" if outlook == "unavailable" else "pending",
    }

    if outlook == "unavailable":
        return hybrid

    try:
        response = invoke_with_retry(hybrid_chain, {
            "company": company.company_name,
            "fundamental": json.dumps({k: fundamental.get(k) for k in ("recommendation", "investment_horizon", "reasons", "concerns", "summary")}, indent=2),
            "investment_horizon": investment_horizon,
            "ml_evidence": json.dumps(hybrid["ml_evidence_used"], indent=2),
            "ml_outlook": outlook,
            "agreement": agreed,
            "universe_description": UNIVERSE.get(evidence.get("market"), "its market peers"),
            "limitations": "\n".join(f"- {line}" for line in LIMITATIONS),
            "technical": _technical_line(technical),
        })
        result = response.model_dump()
        proposed = str(result["outlook"]).upper()
        hybrid.update({
            "outlook": proposed if proposed in VALID_OUTLOOKS else hybrid["outlook"],
            "thesis": result["thesis"],
            "reasoning": result["reasoning"],
            "disagreement_explanation": result["disagreement_explanation"] if agreed in ("Conflicting", "Mixed") else "",
            "key_risks": result["key_risks"] or hybrid["key_risks"],
            "synthesis": "complete",
        })
    except Exception:
        logger.exception("Hybrid synthesis failed | Company=%s", company.company_name)
        hybrid["synthesis"] = "failed"
        hybrid["reasoning"] = "The hybrid synthesis step failed, so the outlook shown is the fundamental research view."

    return hybrid
