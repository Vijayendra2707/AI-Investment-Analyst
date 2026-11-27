import re

from fastapi import APIRouter, Depends, Header, HTTPException, Request
from pydantic import BaseModel, Field, field_validator

from api.responses import error_response, success_response
from config.settings import settings
from services.auth_service import AuthError, auth_service
from utils.rate_limit import RateLimiter, client_ip

router = APIRouter(
    prefix="/auth",
    tags=["Auth"],
)

EMAIL_PATTERN = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")

# Login: per IP and per account, so one IP can't spray many accounts and
# many IPs can't hammer one account unnoticed.
login_ip_limiter = RateLimiter(settings.RATE_LIMIT_LOGIN * 3, settings.RATE_LIMIT_LOGIN_WINDOW_SECONDS, "login")
login_account_limiter = RateLimiter(settings.RATE_LIMIT_LOGIN, settings.RATE_LIMIT_LOGIN_WINDOW_SECONDS, "login")
signup_limiter = RateLimiter(settings.RATE_LIMIT_SIGNUP, settings.RATE_LIMIT_SIGNUP_WINDOW_SECONDS, "sign-up")


class SignupRequest(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    email: str = Field(max_length=254)
    password: str = Field(min_length=8, max_length=128)

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str) -> str:
        if not EMAIL_PATTERN.match(value.strip()):
            raise ValueError("Invalid email address")
        return value


class LoginRequest(BaseModel):
    email: str = Field(max_length=254)
    password: str = Field(max_length=128)


def get_current_user(authorization: str | None = Header(default=None)) -> dict:
    """FastAPI dependency: resolves the Bearer token to a user or raises 401."""

    if not authorization or not authorization.lower().startswith("bearer "):
        raise HTTPException(status_code=401, detail="Not authenticated")

    try:
        user_id = auth_service.verify_token(authorization[7:].strip())
    except AuthError as exc:
        raise HTTPException(status_code=401, detail=exc.message)

    user = auth_service.get_user(user_id)

    if not user:
        raise HTTPException(status_code=401, detail="User not found")

    return user


def _auth_payload(user: dict) -> dict:
    return {
        "token": auth_service.create_token(user["id"]),
        "user": user,
    }


@router.post("/signup")
def signup(request: SignupRequest, http_request: Request):
    signup_limiter.check(client_ip(http_request))

    try:
        user = auth_service.signup(request.name, request.email, request.password)
    except AuthError as exc:
        return error_response(exc.message, exc.status_code)

    return success_response(_auth_payload(user), status_code=201)


@router.post("/login")
def login(request: LoginRequest, http_request: Request):
    login_ip_limiter.check(client_ip(http_request))
    login_account_limiter.check(request.email.strip().lower())

    try:
        user = auth_service.login(request.email, request.password)
    except AuthError as exc:
        return error_response(exc.message, exc.status_code)

    return success_response(_auth_payload(user))


@router.get("/me")
def me(user: dict = Depends(get_current_user)):
    return success_response(user)
