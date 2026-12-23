"""Turns a finished LangGraph state into the /chat response payload."""

from fastapi.encoders import jsonable_encoder


def build_details(result: dict) -> dict:
    """Per-company agent outputs, exposed alongside the workflow response."""

    details = {}

    for company in result.get("companies", []):

        key = company.key

        details[key] = {
            "finance": result.get("finance", {}).get(key),
            "news": result.get("news", {}).get(key),
            "risks": result.get("risks", {}).get(key),
            "recommendation": result.get("recommendation", {}).get(key),
            "sources": result.get("sources", {}).get(key, []),
            "technicals": result.get("technicals", {}).get(key),
        }

    return details


def build_payload(result: dict) -> dict:
    """JSON-safe {workflow, companies, response, details} for the frontend."""

    workflow_value = result.get("workflow")
    workflow = getattr(workflow_value, "value", workflow_value) or ""

    if workflow == "investment":
        response = result.get("report", {})
    elif workflow == "comparison":
        response = result.get("comparison", {})
    elif workflow == "news":
        response = result.get("news", {})
    elif workflow == "finance":
        response = result.get("finance", {})
    elif workflow == "news_finance":
        response = {"news": result.get("news", {}), "finance": result.get("finance", {})}
    else:
        response = {}

    return jsonable_encoder({
        "workflow": workflow,
        "companies": [company.model_dump() for company in result.get("companies", [])],
        "response": response,
        "details": build_details(result),
    })
