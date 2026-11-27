"""FMP caching, quota circuit breaker, plan-gap memory and the Yahoo fallback chain."""

from unittest import mock

import pytest
import requests

import tools.finance_tool as ft
import tools.market_data as md


def fake_response(status: int, body=None):
    response = requests.Response()
    response.status_code = status
    response._content = (str(body).replace("'", '"') if body is not None else "[]").encode()
    return response


@pytest.fixture
def http(monkeypatch):
    """Replace FMP HTTP calls; returns a list that records each call."""
    calls = []

    def install(handler):
        def fake_get(url, params=None, timeout=None):
            calls.append((url, dict(params or {})))
            return handler(url, params or {})

        monkeypatch.setattr(ft.requests, "get", fake_get)
        return calls

    return install


def test_fmp_results_are_cached(http):
    calls = http(lambda url, params: fake_response(200, [{"symbol": "NVDA", "price": 100}]))
    assert ft._get("quote", {"symbol": "NVDA"}) == [{"symbol": "NVDA", "price": 100}]
    assert ft._get("quote", {"symbol": "NVDA"}) == [{"symbol": "NVDA", "price": 100}]
    assert len(calls) == 1
    assert calls[0][1]["apikey"] == "test-fmp-key"


def test_quota_429_opens_breaker(http):
    calls = http(lambda url, params: fake_response(429))
    with pytest.raises(requests.HTTPError):
        ft._get("profile", {"symbol": "A"})
    assert not ft.fmp_available()
    for ticker in ("B", "C"):
        with pytest.raises(ft.FMPUnavailable):
            ft._get("profile", {"symbol": ticker})
    assert len(calls) == 1, "no further FMP requests during cool-down"


def test_plan_errors_are_remembered(http):
    calls = http(lambda url, params: fake_response(402))
    for _ in range(3):
        with pytest.raises(requests.HTTPError) as excinfo:
            ft._get("profile", {"symbol": "RELIANCE.NS"})
        assert excinfo.value.response.status_code == 402
    assert len(calls) == 1


def test_stale_data_served_when_provider_fails(http, monkeypatch):
    http(lambda url, params: fake_response(200, [{"symbol": "X", "price": 1}]))
    ft._get("quote", {"symbol": "X"})

    # Expire the fresh copy, then make FMP fail.
    with ft.cache._connect() as conn:
        conn.execute("UPDATE cache SET expires_at = 0")
    http(lambda url, params: fake_response(500))
    assert ft._get("quote", {"symbol": "X"}) == [{"symbol": "X", "price": 1}]


def test_quote_falls_back_to_yahoo(http, monkeypatch):
    http(lambda url, params: fake_response(402))
    monkeypatch.setattr(md, "_yahoo_quote", lambda t: {"price": 1387.0, "currency": "INR", "source": md.YAHOO})
    quote = md.get_quote("RELIANCE.NS")
    assert quote["source"] == "Yahoo Finance" and quote["price"] == 1387.0


def test_quote_not_covered_anywhere(http, monkeypatch):
    http(lambda url, params: fake_response(402))

    def missing(ticker):
        raise md.NotCovered(ticker)

    monkeypatch.setattr(md, "_yahoo_quote", missing)
    with pytest.raises(md.NotCovered):
        md.get_quote("ZZZQQQ")


def test_snapshot_endpoint_uses_yahoo_when_fmp_unavailable(client, make_user, http, monkeypatch):
    from api.routers import market

    http(lambda url, params: fake_response(429))
    monkeypatch.setattr(market, "yahoo_snapshot", lambda t: {"ticker": t, "source": "Yahoo Finance", "price": 10})
    headers, _ = make_user()
    data = client.get("/market/NVDA/snapshot", headers=headers).json()["data"]
    assert data["source"] == "Yahoo Finance"


def test_financial_data_fills_gaps_from_yahoo(http, monkeypatch):
    http(lambda url, params: fake_response(429))
    monkeypatch.setattr(md, "_yahoo_snapshot", lambda t: {
        "company_name": "Reliance", "sector": "Energy", "industry": "Oil", "price": 1387.0, "market_cap": 1.0,
        "revenue": 2.0, "net_income": 3.0, "eps": 4.0, "pe_ratio": 22.8, "roe": 0.08,
    })
    data = ft.get_financial_data("RELIANCE.NS")
    assert data["pe_ratio"] == 22.8
    assert data["data_source"].startswith("Yahoo Finance")


def test_financial_data_empty_when_no_provider(http, monkeypatch):
    http(lambda url, params: fake_response(429))

    def missing(ticker):
        raise md.NotCovered(ticker)

    monkeypatch.setattr(md, "_yahoo_snapshot", missing)
    assert ft.get_financial_data("ZZZQQQ") == {}, "FinanceAgent relies on {} to report missing data"


def test_describe_error_hides_api_key():
    exc = requests.HTTPError("failed for url: https://fmp/quote?symbol=A&apikey=SECRET123&x=1")
    assert "SECRET123" not in md.describe_error(exc)
    response_exc = requests.HTTPError("x", response=fake_response(429))
    assert md.describe_error(response_exc) == "HTTP 429"


def test_company_search_prefers_yahoo_and_groups(monkeypatch):
    import tools.company_resolver as cr

    monkeypatch.setattr(cr, "yahoo_search", lambda q, limit=10: [
        {"symbol": "ACN", "name": "Accenture plc", "exchange": "NYSE", "exchangeFullName": "NYSE", "currency": "USD"},
        {"symbol": "CSA.F", "name": "ACCENTURE PLC   R", "exchange": "FRA", "exchangeFullName": "Frankfurt", "currency": "EUR"},
        {"symbol": "XX", "name": "Leverage Shares 2x Accenture", "exchange": "LSE", "exchangeFullName": "LSE", "currency": "GBP"},
    ])
    with mock.patch.object(cr, "search_by_symbol") as fmp:
        groups = cr.search_company_groups("accenture")
    fmp.assert_not_called()
    assert [g["ticker"] for g in groups] == ["ACN"]
    assert groups[0]["listings"] == 2
