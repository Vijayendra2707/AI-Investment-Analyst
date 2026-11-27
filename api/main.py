from fastapi import FastAPI

from fastapi.middleware.cors import CORSMiddleware
from config.settings import settings
from api.routers.health import router as health_router
from api.routers.chat import router as chat_router
from api.handlers.exceptions import register_exception_handlers
from api.routers.conversation import router as conversation_router
from api.routers.auth import router as auth_router
from api.routers.market import router as market_router
from api.routers.library import router as library_router
from api.routers.portfolio import router as portfolio_router
from api.routers.screener import router as screener_router
from api.routers.jobs import router as jobs_router
from api.routers.ml import router as ml_router
app = FastAPI(
    title="AI Investment Analyst API",
    description="Multi-Agent Investment Analyst powered by LangGraph",
    version="1.0.0",
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)
register_exception_handlers(app)

app.include_router(health_router)
app.include_router(auth_router)
app.include_router(market_router)
app.include_router(library_router)
app.include_router(portfolio_router)
app.include_router(screener_router)
app.include_router(jobs_router)
app.include_router(ml_router)
app.include_router(chat_router)
app.include_router(conversation_router)