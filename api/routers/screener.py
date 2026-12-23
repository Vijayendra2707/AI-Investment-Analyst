from fastapi import APIRouter, Depends

from api.responses import error_response, success_response
from api.routers.auth import get_current_user
from tools.screener import get_screener
from utils.logger import logger

router = APIRouter(
    prefix="/screener",
    tags=["Screener"],
    dependencies=[Depends(get_current_user)],
)


@router.get("")
def screener():
    """Metrics for every stock in the ML research universe (cached for an hour)."""

    try:
        return success_response(get_screener())
    except Exception:
        logger.exception("Screener build failed")
        return error_response("Screener data is unavailable", 502)
