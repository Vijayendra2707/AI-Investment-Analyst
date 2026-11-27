from models.conversation_model import ConversationContext
from utils.logger import logger

class ConversationStore:

    def __init__(self):

        self._store = {}

    def get(self, thread_id: str) -> ConversationContext:

        logger.info(
        "Loading conversation | Thread=%s",
        thread_id,
    )

        if thread_id not in self._store:

            self._store[thread_id] = ConversationContext()

        return self._store[thread_id]

    def save(

        self,

        thread_id: str,

        conversation: ConversationContext,

    ):

        self._store[thread_id] = conversation

    def reset(

        self,

        thread_id: str,

    ):
        logger.info(
        "Conversation reset | Thread=%s",
        thread_id,
    )

        self._store[thread_id] = ConversationContext()


conversation_store = ConversationStore()