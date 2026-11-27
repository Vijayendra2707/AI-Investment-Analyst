from llms.llm import llm

from prompts.news_prompts import news_prompt
from models.news_model import NewsOutput

from tools.search_tool import search_news
from utils.retry import invoke_with_retry

structured_llm = llm.with_structured_output(
    NewsOutput
)

news_chain = news_prompt | structured_llm


def _extract_sources(articles) -> list[dict]:
    """Keep the citation fields of the search results passed to the LLM."""

    results = articles.get("results", []) if isinstance(articles, dict) else []

    return [
        {
            "title": item.get("title"),
            "url": item.get("url"),
            "snippet": (item.get("content") or "")[:400],
            "published_date": item.get("published_date"),
        }
        for item in results
        if isinstance(item, dict) and item.get("url")
    ]


def news_agent(state):

    news_results = {}
    sources = {}
    print("=" * 80)
    print("NEWS AGENT INPUT")
    print("Companies:")

    for company in state["companies"]:
        print(company)

    print("=" * 80)
    # ----------------------------------
    # No companies
    # ----------------------------------

    if not state["companies"]:

        return {
            "news": {},
            "sources": {},
        }

    # ----------------------------------
    # Process each company
    # ----------------------------------

    for company in state["companies"]:

        # ----------------------------------
        # Search News
        # ----------------------------------

        articles = search_news(
            company.company_name
        )

        sources[company.key] = _extract_sources(articles)

        if not articles:

            news_results[company.key] = {

                "company_name": company.company_name,

                "summary":
                "No recent news could be found."

            }

            continue

        # ----------------------------------
        # LLM Summary
        # ----------------------------------

        try:

            response = invoke_with_retry(

                news_chain,

                {

                    "company": company.company_name,

                    "search_results": articles

                }

            )

            news_results[company.key] = response.model_dump()

        except Exception as e:

            news_results[company.key] = {

                "company_name": company.company_name,

                "summary": f"News analysis failed: {str(e)}"

            }

    # ----------------------------------
    # Return
    # ----------------------------------

    return {

        "news": news_results,

        "sources": sources,

    }