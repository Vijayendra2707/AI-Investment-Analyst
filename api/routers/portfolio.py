"""Portfolio holdings with live valuation. All data is scoped to the caller."""

import re
from concurrent.futures import ThreadPoolExecutor

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field, field_validator

from api.responses import error_response, success_response
from api.routers.auth import get_current_user
from services.library_service import LibraryError, portfolio_service
from tools.market_data import NotCovered, get_quote

router = APIRouter(prefix="/portfolio", tags=["Portfolio"])

TICKER_PATTERN = re.compile(r"^[A-Za-z0-9.\-^]{1,15}$")


class HoldingCreate(BaseModel):
    ticker: str = Field(min_length=1, max_length=15)
    company_name: str | None = Field(default=None, max_length=200)
    exchange: str | None = Field(default=None, max_length=40)
    currency: str | None = Field(default=None, max_length=8)
    quantity: float = Field(gt=0, le=1e12)
    average_cost: float = Field(ge=0, le=1e12)

    @field_validator("ticker")
    @classmethod
    def validate_ticker(cls, value: str) -> str:
        if not TICKER_PATTERN.match(value.strip()):
            raise ValueError("Invalid ticker")
        return value.strip().upper()


class HoldingUpdate(BaseModel):
    quantity: float = Field(gt=0, le=1e12)
    average_cost: float = Field(ge=0, le=1e12)


def _value(holding: dict) -> dict:
    """Attach the latest quote and derived P&L. Values stay in the listing currency."""

    try:
        quote = get_quote(holding["ticker"])
    except NotCovered:
        return {**holding, "quote_status": "not_covered"}
    except Exception:
        return {**holding, "quote_status": "unavailable"}

    price = quote.get("price")
    if price is None:
        return {**holding, "quote_status": "unavailable"}

    quantity = holding["quantity"]
    cost_basis = quantity * holding["average_cost"]
    market_value = quantity * price
    pnl = market_value - cost_basis
    change = quote.get("change")

    return {
        **holding,
        "currency": holding.get("currency") or quote.get("currency"),
        "quote_status": "ok",
        "price": price,
        "change": change,
        "change_percentage": quote.get("change_percentage"),
        "quote_source": quote.get("source"),
        "market_value": market_value,
        "cost_basis": cost_basis,
        "unrealized_pnl": pnl,
        "unrealized_pnl_percentage": (pnl / cost_basis * 100) if cost_basis else None,
        "day_change_value": quantity * change if change is not None else None,
    }


def _totals(holdings: list[dict]) -> list[dict]:
    """Totals per currency. Holdings without a quote or currency are excluded."""

    groups: dict[str, dict] = {}

    for h in holdings:
        if h.get("quote_status") != "ok" or not h.get("currency"):
            continue

        group = groups.setdefault(h["currency"], {
            "currency": h["currency"],
            "market_value": 0.0,
            "cost_basis": 0.0,
            "day_change_value": 0.0,
            "holdings": 0,
        })
        group["market_value"] += h["market_value"]
        group["cost_basis"] += h["cost_basis"]
        group["day_change_value"] += h.get("day_change_value") or 0.0
        group["holdings"] += 1

    for group in groups.values():
        group["unrealized_pnl"] = group["market_value"] - group["cost_basis"]
        group["unrealized_pnl_percentage"] = (
            group["unrealized_pnl"] / group["cost_basis"] * 100 if group["cost_basis"] else None
        )

    # Different currencies aren't comparable, so order by number of holdings, then code.
    return sorted(groups.values(), key=lambda g: (-g["holdings"], g["currency"]))


@router.get("")
def get_portfolio(user: dict = Depends(get_current_user)):
    holdings = portfolio_service.list_holdings(user["id"])

    if holdings:
        with ThreadPoolExecutor(max_workers=min(8, len(holdings))) as pool:
            holdings = list(pool.map(_value, holdings))

    return success_response({
        "holdings": holdings,
        "totals": _totals(holdings),
    })


@router.post("")
def add_holding(request: HoldingCreate, user: dict = Depends(get_current_user)):
    try:
        holding = portfolio_service.add_holding(
            user["id"],
            ticker=request.ticker,
            company_name=request.company_name,
            exchange=request.exchange,
            currency=request.currency.upper() if request.currency else None,
            quantity=request.quantity,
            average_cost=request.average_cost,
        )
    except LibraryError as exc:
        return error_response(exc.message, exc.status_code)

    return success_response(holding, status_code=201)


@router.patch("/{holding_id}")
def update_holding(holding_id: str, request: HoldingUpdate, user: dict = Depends(get_current_user)):
    try:
        portfolio_service.update_holding(user["id"], holding_id, request.quantity, request.average_cost)
    except LibraryError as exc:
        return error_response(exc.message, exc.status_code)

    return success_response({"id": holding_id})


@router.delete("/{holding_id}")
def delete_holding(holding_id: str, user: dict = Depends(get_current_user)):
    try:
        portfolio_service.delete_holding(user["id"], holding_id)
    except LibraryError as exc:
        return error_response(exc.message, exc.status_code)

    return success_response({"id": holding_id})
