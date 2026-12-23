import pytest

from tools.market_data import NotCovered


def fake_quotes(prices: dict):
    def get_quote(ticker):
        if ticker not in prices:
            raise NotCovered(ticker)
        price, currency = prices[ticker]
        return {"price": price, "change": 1.0, "change_percentage": 1.0, "currency": currency, "source": "test"}

    return get_quote


def test_report_crud(client, make_user):
    headers, _ = make_user()
    body = {"title": "My report", "company_name": "NVIDIA", "ticker": "nvda", "query": "Analyze NVIDIA",
            "workflow": "investment", "payload": {"version": 1, "result": {"x": 1}}}
    report = client.post("/reports", headers=headers, json=body).json()["data"]
    assert report["ticker"] == "NVDA"

    full = client.get(f"/reports/{report['id']}", headers=headers).json()["data"]
    assert full["payload"] == body["payload"]

    assert client.patch(f"/reports/{report['id']}", headers=headers, json={"title": "Renamed"}).status_code == 200
    assert client.get("/reports", headers=headers).json()["data"][0]["title"] == "Renamed"

    assert client.delete(f"/reports/{report['id']}", headers=headers).status_code == 200
    assert client.get("/reports", headers=headers).json()["data"] == []


def test_watchlist_quotes_and_validation(client, make_user, monkeypatch):
    from api.routers import library

    monkeypatch.setattr(library, "get_quote", fake_quotes({"AAPL": (200.0, "USD")}))
    headers, _ = make_user()

    assert client.post("/watchlist", headers=headers, json={"ticker": "aapl", "company_name": "Apple"}).status_code == 201
    assert client.post("/watchlist", headers=headers, json={"ticker": "ZZZZ"}).status_code == 201
    assert client.post("/watchlist", headers=headers, json={"ticker": "bad ticker!"}).status_code == 422

    items = {i["ticker"]: i for i in client.get("/watchlist", headers=headers).json()["data"]}
    assert items["AAPL"]["quote_status"] == "ok" and items["AAPL"]["price"] == 200.0
    assert items["ZZZZ"]["quote_status"] == "not_covered"


def test_portfolio_valuation_per_currency(client, make_user, monkeypatch):
    from api.routers import portfolio

    monkeypatch.setattr(portfolio, "get_quote", fake_quotes({"NVDA": (150.0, "USD"), "AAPL": (300.0, "USD"), "RELIANCE.NS": (1400.0, "INR")}))
    headers, _ = make_user()
    for ticker, qty, cost, currency in [("NVDA", 10, 100, "USD"), ("AAPL", 1, 400, "USD"), ("RELIANCE.NS", 5, 1200, "INR"), ("GONE", 1, 1, "USD")]:
        assert client.post("/portfolio", headers=headers, json={"ticker": ticker, "quantity": qty, "average_cost": cost, "currency": currency}).status_code == 201

    data = client.get("/portfolio", headers=headers).json()["data"]
    holdings = {h["ticker"]: h for h in data["holdings"]}

    assert holdings["NVDA"]["market_value"] == 1500
    assert holdings["NVDA"]["unrealized_pnl"] == 500
    assert holdings["NVDA"]["unrealized_pnl_percentage"] == pytest.approx(50)
    assert holdings["AAPL"]["unrealized_pnl"] == -100
    assert holdings["GONE"]["quote_status"] == "not_covered"

    totals = {t["currency"]: t for t in data["totals"]}
    assert set(totals) == {"USD", "INR"}, "currencies are never summed together"
    assert totals["USD"]["market_value"] == 1800 and totals["USD"]["cost_basis"] == 1400
    assert totals["USD"]["holdings"] == 2, "unpriced holdings are excluded"
    assert totals["INR"]["unrealized_pnl"] == 1000


def test_portfolio_rejects_duplicates_and_bad_input(client, make_user):
    headers, _ = make_user()
    ok = {"ticker": "NVDA", "quantity": 1, "average_cost": 1}
    assert client.post("/portfolio", headers=headers, json=ok).status_code == 201
    assert client.post("/portfolio", headers=headers, json=ok).status_code == 409
    assert client.post("/portfolio", headers=headers, json={**ok, "ticker": "AMD", "quantity": 0}).status_code == 422
    assert client.post("/portfolio", headers=headers, json={**ok, "ticker": "AMD", "average_cost": -1}).status_code == 422


@pytest.mark.parametrize(
    "query,expected",
    [
        ("analyse my portofolio", True),
        ("Analyze my portfolio", True),
        ("how are my holdings doing", True),
        ("risks in my investments", True),
        ("Analyze NVIDIA", False),
        ("compare apple and microsoft", False),
        ("portfolio theory explained", False),
    ],
)
def test_portfolio_query_detection(query, expected):
    from services.portfolio_analysis import is_portfolio_query

    assert is_portfolio_query(query) is expected


def test_empty_portfolio_analysis(make_user):
    from services.portfolio_analysis import analyze_portfolio

    _, user = make_user()
    result = analyze_portfolio(user["id"], "analyze my portfolio")
    assert result["empty"] is True and "empty" in result["message"]


def test_portfolio_metrics_weights_and_concentration():
    from services.portfolio_analysis import build_metrics

    holdings = [
        {"ticker": "A", "currency": "USD", "quote_status": "ok", "market_value": 750, "unrealized_pnl": 0, "unrealized_pnl_percentage": 0},
        {"ticker": "B", "currency": "USD", "quote_status": "ok", "market_value": 250, "unrealized_pnl": 0, "unrealized_pnl_percentage": 0},
        {"ticker": "C", "currency": "USD", "quote_status": "not_covered"},
    ]
    totals = [{"currency": "USD", "market_value": 1000, "cost_basis": 1000, "unrealized_pnl": 0, "unrealized_pnl_percentage": 0, "day_change_value": 0}]
    metrics = build_metrics(holdings, totals)
    group = metrics["groups"][0]
    assert group["largest_position_pct"] == 75.0
    # 1 / (0.75^2 + 0.25^2) = 1.6
    assert group["effective_number_of_holdings"] == 1.6
    assert metrics["unpriced_holdings"] == ["C"]
