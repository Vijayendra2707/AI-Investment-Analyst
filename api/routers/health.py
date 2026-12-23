from fastapi import APIRouter

from api.responses import success_response

router = APIRouter()


@router.get("/health")
def health():

    return success_response(
    {
        "status":"healthy",
        "service":"AI Investment Analyst",
        "version":"1.0.0"
    }
)