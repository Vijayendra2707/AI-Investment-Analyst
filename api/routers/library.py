"""Saved reports and watchlist endpoints. All data is scoped to the caller."""

import re
from concurrent.futures import ThreadPoolExecutor

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field, field_validator

from api.responses import error_response, success_response
from api.routers.auth import get_current_user
from services.library_service import LibraryError, library_service
from tools.market_data import NotCovered, get_quote

router = APIRouter(tags=["Library"])

TICKER_PATTERN = re.compile(r"^[A-Za-z0-9.\-^]{1,15}$")


# ----------------------------------
# Schemas
# ----------------------------------

class SaveReportRequest(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    company_name: str = Field(min_length=1, max_length=200)
    ticker: str | None = Field(default=None, max_length=15)
    query: str = Field(min_length=1, max_length=2000)
    workflow: str = Field(max_length=40)
    # The /chat response data the report was rendered from
    payload: dict


class RenameReportRequest(BaseModel):
    title: str = Field(min_length=1, max_length=120)


class WatchlistAddRequest(BaseModel):
    ticker: str = Field(min_length=1, max_length=15)
    company_name: str | None = Field(default=None, max_length=200)
    exchange: str | None = Field(default=None, max_length=40)

    @field_validator("ticker")
    @classmethod
    def validate_ticker(cls, value: str) -> str:
        if not TICKER_PATTERN.match(value.strip()):
            raise ValueError("Invalid ticker")
        return value.strip().upper()


def _library_error(exc: LibraryError):
    return error_response(exc.message, exc.status_code)


# ----------------------------------
# Saved reports
# ----------------------------------

@router.get("/reports")
def list_reports(user: dict = Depends(get_current_user)):
    return success_response(library_service.list_reports(user["id"]))


@router.get("/reports/{report_id}")
def get_report(report_id: str, user: dict = Depends(get_current_user)):
    try:
        return success_response(library_service.get_report(user["id"], report_id))
    except LibraryError as exc:
        return _library_error(exc)


@router.post("/reports")
def save_report(request: SaveReportRequest, user: dict = Depends(get_current_user)):
    try:
        report = library_service.save_report(
            user["id"],
            title=request.title.strip(),
            company_name=request.company_name.strip(),
            ticker=request.ticker.strip().upper() if request.ticker else None,
            query=request.query.strip(),
            workflow=request.workflow,
            payload=request.payload,
        )
    except LibraryError as exc:
        return _library_error(exc)

    return success_response(report, status_code=201)


@router.patch("/reports/{report_id}")
def rename_report(
    report_id: str,
    request: RenameReportRequest,
    user: dict = Depends(get_current_user),
):
    try:
        library_service.rename_report(user["id"], report_id, request.title.strip())
    except LibraryError as exc:
        return _library_error(exc)

    return success_response({"id": report_id, "title": request.title.strip()})


@router.delete("/reports/{report_id}")
def delete_report(report_id: str, user: dict = Depends(get_current_user)):
    try:
        library_service.delete_report(user["id"], report_id)
    except LibraryError as exc:
        return _library_error(exc)

    return success_response({"id": report_id})


# ----------------------------------
# Watchlist
# ----------------------------------

def _quote(ticker: str) -> dict:
    """Latest quote: FMP, falling back to Yahoo Finance for listings FMP doesn't cover."""

    try:
        quote = get_quote(ticker)
    except NotCovered:
        return {"quote_status": "not_covered"}
    except Exception:
        return {"quote_status": "unavailable"}

    return {"quote_status": "ok", **quote}


@router.get("/watchlist")
def list_watchlist(
    quotes: bool = True,
    user: dict = Depends(get_current_user),
):
    items = library_service.list_watchlist(user["id"])

    if not items or not quotes:
        return success_response(items)

    with ThreadPoolExecutor(max_workers=min(8, len(items))) as pool:
        quotes = list(pool.map(lambda item: _quote(item["ticker"]), items))

    return success_response([
        {**item, **quote} for item, quote in zip(items, quotes)
    ])


@router.post("/watchlist")
def add_to_watchlist(request: WatchlistAddRequest, user: dict = Depends(get_current_user)):
    try:
        item = library_service.add_to_watchlist(
            user["id"], request.ticker, request.company_name, request.exchange
        )
    except LibraryError as exc:
        return _library_error(exc)

    return success_response(item, status_code=201)


@router.delete("/watchlist/{ticker}")
def remove_from_watchlist(ticker: str, user: dict = Depends(get_current_user)):
    if not TICKER_PATTERN.match(ticker):
        return error_response("Invalid ticker", 400)

    library_service.remove_from_watchlist(user["id"], ticker)

    return success_response({"ticker": ticker.upper()})
