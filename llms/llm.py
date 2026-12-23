from langchain_groq import ChatGroq
import os
from config.settings import settings

llm=ChatGroq(
    model="openai/gpt-oss-120b",
    api_key = settings.GROQ_API_KEY,
    temperature=0.2
)