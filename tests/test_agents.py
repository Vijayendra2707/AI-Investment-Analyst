"""
Agent contract tests with the LLM stubbed out.

They check what each agent puts into the graph state (shape and fallbacks),
and run the full investment workflow end to end without network or LLM.
"""

import pytest

from models.company_model import Company
from models.finance_model import FinanceOutput
from models.news_model import NewsOutput
from models.recommendation_model import RecommendationOutput
from models.report_model import ReportOutput
from models.risk_model import RiskOutput
from services.chat_payload import build_payload

NVDA = Company(input_name="NVIDIA", company_name="NVIDIA Corporation", ticker="NVDA", exchange="NASDAQ", is_public=True)
PRIVATE = Company(input_name="OpenAI", company_name="OpenAI", ticker=None, exchange="Unknown", is_public=False)


class StubChain:
    def __init__(self, output=None, error: Exception | None = None):
        self.output, self.error, self.inputs = output, error, []

    def invoke(self, data):
        self.inputs.append(data)
        if self.error:
            raise self.error
        return self.output


FINANCE = FinanceOutput(financial_health="Strong", growth_potential="High", profitability="High", valuation="Fair",
                        strengths=["Margins"], weaknesses=["Valuation"], summary="Solid.")
NEWS = NewsOutput(news_summary="Busy quarter.", key_events=["Launch"], opportunities=["AI"], risks=["Export rules"],
                  investor_impact="Positive")
RISK = RiskOutput(company_name="NVIDIA Corporation", risk_score=45, overall_risk="Moderate", financial_risks=["x"],
                  market_risks=["y"], operational_risks=["z"], opportunities=["o"], summary="Moderate risk.")
REC = RecommendationOutput(company_name="NVIDIA Corporation", recommendation="HOLD", confidence=70,
                           investment_horizon="Long Term", reasons=["r"], concerns=["c"], summary="Hold.")
REPORT = ReportOutput(company="NVIDIA Corporation", executive_summary="Exec.", news_summary="N", financial_summary="F",
                      risk_summary="R", recommendation_summary="Rec", overall_confidence="Medium", conclusion="Done.")

TAVILY_RESULTS = {"results": [
    {"url": "https://news.example/a", "title": "A", "content": "x" * 600, "published_date": "2026-11-20"},
    {"url": "", "title": "no url"},
]}


@pytest.fixture
def stub_tools(monkeypatch):
    import agents.finance_agent as finance_agent
    import agents.news_agent as news_agent

    monkeypatch.setattr(finance_agent, "get_financial_data", lambda t: {"company": "NVIDIA", "price": 100})
    monkeypatch.setattr(news_agent, "search_news", lambda q: TAVILY_RESULTS)


def test_finance_agent_output(monkeypatch, stub_tools):
    import agents.finance_agent as agent

    chain = StubChain(FINANCE)
    monkeypatch.setattr(agent, "finance_chain", chain)
    out = agent.finance_agent({"companies": [NVDA, PRIVATE]})["finance"]

    assert out["NVDA"]["valuation"] == "Fair"
    assert "not publicly listed" in out["OpenAI"]["summary"]
    assert chain.inputs[0]["financial_data"]["price"] == 100


def test_finance_agent_handles_missing_data_and_llm_errors(monkeypatch):
    import agents.finance_agent as agent

    monkeypatch.setattr(agent, "get_financial_data", lambda t: {})
    assert agent.finance_agent({"companies": [NVDA]})["finance"]["NVDA"]["summary"] == "Financial data could not be retrieved."

    monkeypatch.setattr(agent, "get_financial_data", lambda t: {"price": 1})
    monkeypatch.setattr(agent, "finance_chain", StubChain(error=RuntimeError("llm down")))
    assert agent.finance_agent({"companies": [NVDA]})["finance"]["NVDA"]["summary"].startswith("Finance analysis failed")


def test_news_agent_keeps_sources(monkeypatch, stub_tools):
    import agents.news_agent as agent

    monkeypatch.setattr(agent, "news_chain", StubChain(NEWS))
    out = agent.news_agent({"companies": [NVDA]})

    assert out["news"]["NVDA"]["news_summary"] == "Busy quarter."
    assert out["sources"]["NVDA"] == [
        {"title": "A", "url": "https://news.example/a", "snippet": "x" * 400, "published_date": "2026-11-20"}
    ], "results without a URL are dropped and snippets capped"


def test_report_agent_requires_prerequisites(monkeypatch):
    import agents.report_agent as agent

    monkeypatch.setattr(agent, "report_chain", StubChain(REPORT))
    out = agent.report_agent({"companies": [NVDA], "analysis_context": {}, "risks": {}, "recommendation": {}})
    assert "prerequisite analysis is missing" in out["report"]["NVDA"]["summary"]


def test_investment_workflow_end_to_end(monkeypatch, stub_tools):
    """Runs the real LangGraph investment workflow with every LLM stubbed."""
    import agents.finance_agent as finance
    import agents.news_agent as news
    import agents.recommendation_agent as recommendation
    import agents.report_agent as report
    import agents.risk_agent as risk
    from graphs.workflows.investment_graph import investment_graph
    from models.conversation_model import ConversationContext
    from models.workflow import Workflow
    from services.graph_service import initial_state

    monkeypatch.setattr(finance, "finance_chain", StubChain(FINANCE))
    monkeypatch.setattr(news, "news_chain", StubChain(NEWS))
    monkeypatch.setattr(risk, "risk_chain", StubChain(RISK))
    monkeypatch.setattr(recommendation, "recommendation_chain", StubChain(REC))
    monkeypatch.setattr(report, "report_chain", StubChain(REPORT))

    state = initial_state("Analyze NVIDIA", ConversationContext())
    state.update({"workflow": Workflow.INVESTMENT, "companies": [NVDA]})
    result = investment_graph.invoke(state)

    payload = build_payload(result)
    assert payload["workflow"] == "investment"
    assert payload["response"]["NVDA"]["executive_summary"] == "Exec."
    details = payload["details"]["NVDA"]
    assert details["risks"]["risk_score"] == 45
    assert details["recommendation"]["recommendation"] == "HOLD"
    assert details["sources"][0]["url"] == "https://news.example/a"
    assert payload["companies"][0]["ticker"] == "NVDA"
