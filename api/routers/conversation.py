from fastapi import APIRouter, Depends

from api.routers.auth import get_current_user
from api.routers.chat import ensure_thread_owner

from api.responses import success_response
from api.schemas import ResetConversationRequest

from services.conversation_store import conversation_store

router = APIRouter(
    prefix="/conversation",
    tags=["Conversation"],
)


@router.get("/{thread_id}")
def get_conversation(
    thread_id: str,
    user: dict = Depends(get_current_user),
):

    ensure_thread_owner(thread_id, user)

    conversation = conversation_store.get(thread_id)

    return success_response(

        {

            "companies": [

                company.model_dump()

                for company in conversation.companies

            ],

            "last_query": conversation.last_query,

            "last_workflow": (
                conversation.last_workflow.value
                if conversation.last_workflow
                else None
            ),

            "last_report": conversation.last_report,

            "last_comparison": conversation.last_comparison,

        }

    )


@router.post("/reset")
def reset_conversation(

    request: ResetConversationRequest,

    user: dict = Depends(get_current_user),

):

    ensure_thread_owner(request.thread_id, user)

    conversation_store.reset(

        request.thread_id

    )

    return success_response(

        {

            "message": "Conversation reset."

        }

    )