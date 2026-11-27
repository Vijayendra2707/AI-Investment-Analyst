from fastapi import APIRouter, Depends, HTTPException
from fastapi.encoders import jsonable_encoder

from api.routers.auth import get_current_user
from config.settings import settings
from utils.rate_limit import RateLimiter

from api.schemas import ChatRequest, ChatResponse
from api.responses import success_response
from services.chat_payload import build_payload
from services.graph_service import graph_service
from services.portfolio_analysis import analyze_portfolio, is_portfolio_query
from utils.logger import logger
router = APIRouter(
    prefix="/chat",
    tags=["Chat"],
)

# Each chat runs several LLM, search and market-data calls; cap per user.
chat_limiter = RateLimiter(settings.RATE_LIMIT_CHAT, settings.RATE_LIMIT_CHAT_WINDOW_SECONDS, "analysis")


def ensure_thread_owner(thread_id: str, user: dict):
    """A user may only use threads namespaced with their own user id."""

    if thread_id != user["id"] and not thread_id.startswith(f"{user['id']}:"):
        raise HTTPException(status_code=403, detail="Conversation does not belong to this user")


@router.post(
    "",
    response_model=ChatResponse,
)
def chat(
    request: ChatRequest,
    user: dict = Depends(get_current_user),
):
    ensure_thread_owner(request.thread_id, user)
    chat_limiter.check(user["id"])

    logger.info(
    "Chat request received | Thread=%s | Query=%s",
    request.thread_id,
    request.query,
)
    # ----------------------------------
    # Portfolio questions ("analyze my portfolio") use the user's saved
    # holdings instead of the company-research graph.
    # ----------------------------------

    if is_portfolio_query(request.query):

        logger.info("Portfolio analysis | Thread=%s", request.thread_id)

        return success_response({
            "workflow": "portfolio",
            "companies": [],
            "response": jsonable_encoder(analyze_portfolio(user["id"], request.query)),
            "details": {},
        })

    # ----------------------------------
    # Load conversation
    # ----------------------------------

    result = graph_service.chat(

    thread_id=request.thread_id,

    query=request.query,

)

    payload = build_payload(result)

    logger.info(
        "Chat request completed | Thread=%s | Workflow=%s",
        request.thread_id,
        payload["workflow"],
    )

    return success_response(payload)
