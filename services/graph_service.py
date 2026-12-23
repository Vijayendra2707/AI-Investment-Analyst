from graphs.master_graph import master_graph
from utils.logger import logger
from services.conversation_store import conversation_store


def initial_state(query: str, conversation) -> dict:
    return {
        "query": query,
        "intent": "",
        "confidence": 0.0,
        "workflow": None,
        "conversation": conversation,
        "user_companies": [],
        "companies": [],
        "news": {},
        "sources": {},
        "technicals": {},
        "finance": {},
        "analysis_context": {},
        "comparison": {},
        "risks": {},
        "recommendation": {},
        "report": {},
        "final_response": {},
    }


class GraphService:

    def stream_chat(self, thread_id: str, query: str, on_task=None, should_stop=None) -> dict | None:
        """
        Run the graph, reporting each agent's start and finish.

        on_task(name, phase, error) is called with phase "start" or "end" for
        every node, including nodes inside workflow subgraphs.
        should_stop() is checked between events; returns None if stopped.
        """

        conversation = conversation_store.get(thread_id)
        final = None

        stream = master_graph.stream(
            initial_state(query, conversation),
            config={"configurable": {"thread_id": thread_id}},
            stream_mode=["tasks", "values"],
            subgraphs=True,
        )

        try:
            for namespace, mode, payload in stream:

                if should_stop and should_stop():
                    logger.info("Graph run stopped | Thread=%s", thread_id)
                    return None

                if mode == "tasks" and on_task:
                    phase = "end" if ("result" in payload or "error" in payload) else "start"
                    on_task(payload.get("name"), phase, payload.get("error"))

                elif mode == "values" and not namespace:
                    final = payload
        finally:
            stream.close()

        if final is None:
            raise RuntimeError("Graph finished without a final state")

        conversation_store.save(thread_id, final["conversation"])

        return final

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