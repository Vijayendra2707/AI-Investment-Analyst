from config.settings import settings
from utils.cache import cache
from langchain_tavily import TavilySearch

search_tool = TavilySearch(
    max_results=5,
    topic="news",
    tavily_api_key=settings.TAVILY_API_KEY,
)

def search_news(query: str):
    """Tavily news search, cached for 30 minutes to save credits on repeat analyses."""
    return cache.cached(
        f"tavily-news:{query.strip().lower()}",
        lambda: search_tool.invoke(query),
        ttl=30 * 60,
        stale_ttl=24 * 60 * 60,
    )