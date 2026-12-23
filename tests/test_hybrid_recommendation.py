"""Hybrid recommendation: ML evidence selection, horizon matching, agreement and fallbacks."""

from datetime import date

import pytest

from models.company_model import Company
from models.hybrid_model import HybridSynthesisOutput
from services import hybrid_recommendation as hybrid
from services.ml_signals import agreement, bucket, match_evidence, stock_evidence

TODAY = date(2026, 11, 27)
NVDA = Company(input_name="NVIDIA", company_name="NVIDIA Corporation", ticker="NVDA", exchange="NASDAQ", is_public=True)
PRIVATE = Company(input_name="OpenAI", company_name="OpenAI", ticker=None, exchange="Unknown", is_public=False)


def predictions(statuses: dict, percentiles: dict, as_of: str = "2026-11-25") -> dict:
    """Minimal predictions.json for NVDA (US) with the given status/percentile per horizon."""
    return {
        "generated_at": f"{as_of}T00:00:00+00:00",
        "horizons": {
            h: {
                "horizon_trading_days": {"1M": 21, "3M": 63, "6M": 126, "12M": 252}[h],
                "selected_model": "xgboost",
                "status": {"US": status},
                "acceptance": {"US": {"holdout_independent_periods": 4}},
                "evaluation": {"US": {"holdout_mean_ic": 0.05, "holdout_ic_95ci": [0.0, 0.1], "walk_forward_ics": [0.04, 0.06, 0.05]}},
            }
            for h, status in statuses.items()
        },
        "predictions": {
            "NVDA": {
                "ticker": "NVDA", "market": "US", "sector": "Technology", "as_of": as_of,
                "horizons": {h: {"score": 0.1, "percentile": p, "rank": 5, "universe_size": 70, "drivers": []} for h, p in percentiles.items()},
            }
        },
    }


def fundamental(view="BUY", horizon="Short Term"):
    return {"company_name": "NVIDIA Corporation", "recommendation": view, "confidence": 80, "investment_horizon": horizon,
            "reasons": ["Strong margins"], "concerns": ["Valuation"], "summary": "Research view."}


class StubChain:
    def __init__(self, outlook="BUY", error=None):
        self.outlook, self.error, self.inputs = outlook, error, []

    def invoke(self, data):
        self.inputs.append(data)
        if self.error:
            raise self.error
        return HybridSynthesisOutput(
            outlook=self.outlook, thesis="Hybrid thesis.", reasoning="Weighed both.",
            disagreement_explanation="They differ because...", key_risks=["Valuation"],
        )


@pytest.fixture
def llm(monkeypatch):
    chain = StubChain()
    monkeypatch.setattr(hybrid, "hybrid_chain", chain)
    return chain


def test_aligned_signals(llm):
    data = predictions({"1M": "no_edge", "3M": "validated", "12M": "validated"}, {"1M": 50, "3M": 85, "12M": 90})
    result = hybrid.build_hybrid(NVDA, fundamental("BUY", "Short Term"), predictions=data, today=TODAY)

    assert result["agreement"] == "Aligned"
    assert [e["horizon"] for e in result["ml_evidence_used"]] == ["3M"]
    assert result["ml_evidence_used"][0]["emphasis"] == "primary"
    excluded = {e["horizon"]: e["reason"] for e in result["ml_evidence_excluded"]}
    assert "No edge" in excluded["1M"]
    assert "doesn't match" in excluded["12M"], "12M can't support a short-term call"
    assert result["synthesis"] == "complete" and result["thesis"] == "Hybrid thesis."
    assert result["disagreement_explanation"] == "", "no disagreement text when aligned"
    # The LLM only ever sees eligible, horizon-matched evidence.
    assert '"12M"' not in llm.inputs[0]["ml_evidence"] and '"1M"' not in llm.inputs[0]["ml_evidence"]


def test_conflicting_signals_are_explained_not_overridden(llm):
    llm.outlook = "BUY"
    data = predictions({"3M": "validated"}, {"3M": 10})
    result = hybrid.build_hybrid(NVDA, fundamental("BUY", "Short Term"), predictions=data, today=TODAY)

    assert result["agreement"] == "Conflicting"
    assert result["ml_outlook"]["outlook"] == "unfavorable"
    assert result["disagreement_explanation"].startswith("They differ")
    assert result["fundamental_outlook"]["recommendation"] == "BUY", "research view stays visible"
    assert llm.inputs[0]["agreement"] == "Conflicting"


def test_unavailable_when_no_predictions_or_not_in_universe(llm):
    for data, company in [(None, NVDA), ({"predictions": {}, "horizons": {}}, NVDA), (predictions({}, {}), PRIVATE)]:
        result = hybrid.build_hybrid(company, fundamental("HOLD", "Long Term"), predictions=data or {}, today=TODAY)
        assert result["agreement"] == "Unavailable"
        assert result["outlook"] == "HOLD", "falls back to the research view"
        assert result["synthesis"] == "skipped"
        assert result["ml_evidence_used"] == []
    assert llm.inputs == [], "no LLM call without eligible evidence"


def test_stale_predictions_are_excluded(llm):
    data = predictions({"3M": "validated"}, {"3M": 90}, as_of="2026-10-01")
    result = hybrid.build_hybrid(NVDA, fundamental("BUY", "Short Term"), predictions=data, today=TODAY)
    assert result["agreement"] == "Unavailable"
    assert "stale" in result["ml_evidence_excluded"][0]["reason"]
    assert result["ml_outlook"]["stale"] is True


def test_no_edge_and_weak_horizons_never_used(llm):
    data = predictions({"1M": "no_edge", "3M": "weak_evidence"}, {"1M": 95, "3M": 95})
    result = hybrid.build_hybrid(NVDA, fundamental("BUY", "Short Term"), predictions=data, today=TODAY)
    assert result["ml_evidence_used"] == []
    assert {e["horizon"] for e in result["ml_evidence_excluded"]} == {"1M", "3M"}
    assert result["agreement"] == "Unavailable"


def test_mismatched_horizon_is_excluded(llm):
    data = predictions({"12M": "validated"}, {"12M": 95})
    result = hybrid.build_hybrid(NVDA, fundamental("BUY", "Short Term"), predictions=data, today=TODAY)
    assert result["ml_evidence_used"] == []
    assert "Short Term" in result["ml_evidence_excluded"][0]["reason"]

    long_term = hybrid.build_hybrid(NVDA, fundamental("BUY", "Long Term"), predictions=data, today=TODAY)
    assert [e["horizon"] for e in long_term["ml_evidence_used"]] == ["12M"]


def test_promising_gets_secondary_emphasis_after_validated():
    data = predictions({"1M": "promising", "3M": "validated"}, {"1M": 20, "3M": 80})
    evidence = stock_evidence("NVDA", predictions=data, today=TODAY)
    used, _ = match_evidence(evidence, "Short Term")
    assert [(e["horizon"], e["emphasis"]) for e in used] == [("3M", "primary"), ("1M", "secondary")]
    # Outlook follows the validated (primary) evidence only.
    from services.ml_signals import ml_outlook
    assert ml_outlook(used) == "favorable"


def test_llm_failure_falls_back_to_research_view(monkeypatch):
    monkeypatch.setattr(hybrid, "hybrid_chain", StubChain(error=RuntimeError("groq down")))
    data = predictions({"3M": "validated"}, {"3M": 90})
    result = hybrid.build_hybrid(NVDA, fundamental("SELL", "Short Term"), predictions=data, today=TODAY)
    assert result["synthesis"] == "failed"
    assert result["outlook"] == "SELL"
    assert result["agreement"] == "Conflicting", "agreement is computed even if the LLM step fails"


def test_invalid_llm_outlook_is_ignored(monkeypatch):
    monkeypatch.setattr(hybrid, "hybrid_chain", StubChain(outlook="STRONG BUY"))
    result = hybrid.build_hybrid(NVDA, fundamental("HOLD", "Short Term"), predictions=predictions({"3M": "validated"}, {"3M": 50}), today=TODAY)
    assert result["outlook"] == "HOLD"


@pytest.mark.parametrize(
    "view,outlook,expected",
    [
        ("BUY", "favorable", "Aligned"), ("SELL", "unfavorable", "Aligned"), ("HOLD", "neutral", "Aligned"),
        ("BUY", "unfavorable", "Conflicting"), ("SELL", "favorable", "Conflicting"),
        ("HOLD", "favorable", "Mixed"), ("BUY", "neutral", "Mixed"), ("BUY", "mixed", "Mixed"),
        ("BUY", "unavailable", "Unavailable"),
    ],
)
def test_agreement_table(view, outlook, expected):
    assert agreement(view, outlook) == expected


def test_percentile_buckets_are_thirds_not_probabilities():
    assert bucket(90) == "favorable" and bucket(50) == "neutral" and bucket(10) == "unfavorable"


def test_recommendation_agent_attaches_hybrid(monkeypatch, llm):
    import agents.recommendation_agent as agent
    from models.recommendation_model import RecommendationOutput

    class RecChain:
        def invoke(self, data):
            return RecommendationOutput(company_name="NVIDIA Corporation", recommendation="BUY", confidence=70,
                                        investment_horizon="Short Term", reasons=["r"], concerns=["c"], summary="s")

    monkeypatch.setattr(agent, "recommendation_chain", RecChain())
    monkeypatch.setattr(hybrid, "stock_evidence", lambda ticker, predictions=None, today=None: stock_evidence(
        ticker, predictions=predictions_for_agent, today=TODAY))
    out = agent.recommendation_agent({
        "companies": [NVDA],
        "analysis_context": {"NVDA": {"news": {}, "finance": {}}},
        "risks": {"NVDA": {"risk_score": 40}},
    })["recommendation"]["NVDA"]
    assert out["recommendation"] == "BUY"
    assert out["hybrid"]["agreement"] == "Aligned"


predictions_for_agent = predictions({"3M": "validated"}, {"3M": 88})
