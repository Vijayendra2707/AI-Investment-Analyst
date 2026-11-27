from config.settings import settings
from langchain_tavily import TavilySearch

search_tool = TavilySearch(
    max_results=5,
    topic="news",
    tavily_api_key=settings.TAVILY_API_KEY,
)

def search_news(query: str):
    return search_tool.invoke(query)