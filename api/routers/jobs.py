"""
Background analysis jobs, live progress (Server-Sent Events) and server-side
conversations.

Flow: POST /jobs -> stream GET /jobs/{id}/events -> final event carries the result.
A reload reconnects with GET /conversations/{id} and the events stream.
"""

import json
import time

from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from api.responses import error_response, success_response
from api.routers.auth import get_current_user
from api.routers.chat import chat_limiter
from services.job_service import TERMINAL, JobError, job_service

router = APIRouter(tags=["Jobs"])

CONVERSATION_ID = r"^[a-f0-9]{8,32}$"
POLL_SECONDS = 0.5
HEARTBEAT_SECONDS = 15
MAX_STREAM_SECONDS = 15 * 60


class JobCreate(BaseModel):
    query: str = Field(min_length=1, max_length=2000)
    conversation_id: str | None = Field(default=None, pattern=CONVERSATION_ID)


class ConversationRename(BaseModel):
    title: str = Field(min_length=1, max_length=120)


def _error(exc: JobError):
    return error_response(exc.message, exc.status_code)


# ----------------------------------
# Jobs
# ----------------------------------

@router.post("/jobs", status_code=201)
def create_job(request: JobCreate, user: dict = Depends(get_current_user)):
    chat_limiter.check(user["id"])
    try:
        job = job_service.create_job(user["id"], request.query.strip(), request.conversation_id)
    except JobError as exc:
        return _error(exc)
    return success_response(job, status_code=201)


@router.get("/jobs/{job_id}")
def get_job(job_id: str, user: dict = Depends(get_current_user)):
    try:
        return success_response(job_service.get_job(user["id"], job_id))
    except JobError as exc:
        return _error(exc)


@router.post("/jobs/{job_id}/cancel")
def cancel_job(job_id: str, user: dict = Depends(get_current_user)):
    try:
        return success_response(job_service.cancel_job(user["id"], job_id))
    except JobError as exc:
        return _error(exc)


@router.post("/jobs/{job_id}/retry")
def retry_job(job_id: str, user: dict = Depends(get_current_user)):
    chat_limiter.check(user["id"])
    try:
        return success_response(job_service.retry_job(user["id"], job_id))
    except JobError as exc:
        return _error(exc)


def _sse(event: str, data: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(data, separators=(',', ':'))}\n\n"


@router.get("/jobs/{job_id}/events")
def job_events(job_id: str, user: dict = Depends(get_current_user)):
    """
    SSE stream: `progress` events (status + stages) while running, then one
    `done` event with the full job including the result.
    """

    try:
        job_service.get_job(user["id"], job_id, include_result=False)
    except JobError as exc:
        return _error(exc)

    def stream():
        started = time.monotonic()
        last_update = None
        last_send = time.monotonic()

        while time.monotonic() - started < MAX_STREAM_SECONDS:
            try:
                job = job_service.get_job(user["id"], job_id, include_result=False)
            except JobError:
                yield _sse("gone", {"id": job_id})
                return

            if job["status"] in TERMINAL:
                yield _sse("done", job_service.get_job(user["id"], job_id))
                return

            if job["updated_at"] != last_update:
                last_update = job["updated_at"]
                last_send = time.monotonic()
                yield _sse("progress", job)
            elif time.monotonic() - last_send > HEARTBEAT_SECONDS:
                last_send = time.monotonic()
                yield ": keep-alive\n\n"

            time.sleep(POLL_SECONDS)

        # Client reconnects if the job is still running.
        yield _sse("timeout", {"id": job_id})

    return StreamingResponse(
        stream(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


# ----------------------------------
# Conversations
# ----------------------------------

@router.get("/conversations")
def list_conversations(user: dict = Depends(get_current_user)):
    return success_response(job_service.list_conversations(user["id"]))


@router.get("/conversations/{conversation_id}")
def get_conversation(conversation_id: str, user: dict = Depends(get_current_user)):
    try:
        return success_response(job_service.get_conversation(user["id"], conversation_id))
    except JobError as exc:
        return _error(exc)


@router.patch("/conversations/{conversation_id}")
def rename_conversation(conversation_id: str, request: ConversationRename, user: dict = Depends(get_current_user)):
    try:
        job_service.rename_conversation(user["id"], conversation_id, request.title.strip())
    except JobError as exc:
        return _error(exc)
    return success_response({"id": conversation_id, "title": request.title.strip()})


@router.delete("/conversations/{conversation_id}")
def delete_conversation(conversation_id: str, user: dict = Depends(get_current_user)):
    try:
        job_service.delete_conversation(user["id"], conversation_id)
    except JobError as exc:
        return _error(exc)
    return success_response({"id": conversation_id})
