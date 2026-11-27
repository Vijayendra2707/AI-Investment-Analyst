from graphs.master_graph import master_graph
from utils.logger import logger
from services.conversation_store import conversation_store


class GraphService:

    def chat(
        self,
        thread_id: str,
        query: str,
    ):
        logger.info(
        "Executing graph | Thread=%s",
        thread_id,
        )
        # -------------------------
        # Load conversation
        # -------------------------

        conversation = conversation_store.get(
            thread_id
        )

        # -------------------------
        # Execute graph
        # -------------------------

        result = master_graph.invoke(

            {

                "query": query,

                "intent": "",
                "confidence": 0.0,

                "workflow": None,

                "conversation": conversation,

                "user_companies": [],
                "companies": [],

                "news": {},
                "sources": {},
                "finance": {},

                "analysis_context": {},

                "comparison": {},
                "risks": {},
                "recommendation": {},
                "report": {},

                "final_response": {},

            },

            config={
                "configurable": {

                    "thread_id": thread_id

                }
            }

        )

        logger.info(
        "Saving conversation | Thread=%s",
        thread_id,
    )
        # -------------------------
        # Save updated conversation
        # -------------------------

        conversation_store.save(

            thread_id,

            result["conversation"]

        )

        logger.info(
        "Graph execution completed | Thread=%s",
        thread_id,
    )

        return result


graph_service = GraphService()