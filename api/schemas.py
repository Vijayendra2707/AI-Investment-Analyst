from pydantic import BaseModel, Field


class ChatRequest(BaseModel):
    thread_id: str = Field(
        min_length=1,
        max_length=100,
        pattern=r"^[A-Za-z0-9:_\-]+$",
        description="Unique conversation ID for the user.",
        examples=["demo-user"],
    )

    query: str = Field(
        min_length=1,
        max_length=2000,
        description="User's natural language query.",
        examples=["News about NVIDIA"],
    )


class ChatResponse(BaseModel):
    workflow: str

    companies: list[dict]

    response: dict

    details: dict = {}


class ResetConversationRequest(BaseModel):
    thread_id: str = Field(
        min_length=1,
        max_length=100,
        pattern=r"^[A-Za-z0-9:_\-]+$",
        description="Conversation to reset.",
        examples=["demo-user"],
    )


class ResetConversationResponse(BaseModel):
    message: str


class HealthResponse(BaseModel):
    status: str