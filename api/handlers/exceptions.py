from fastapi import FastAPI, Request

from api.responses import error_response

from utils.logger import logger


def register_exception_handlers(app: FastAPI):

    @app.exception_handler(Exception)
    async def global_exception_handler(
        request: Request,
        exc: Exception,
    ):

        logger.exception(
            "Unhandled exception | Path=%s | Method=%s",
            request.url.path,
            request.method,
        )

        return error_response(
            message="Internal Server Error",
            status_code=500,
        )