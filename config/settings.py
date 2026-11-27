from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):

    # Required API keys
    GROQ_API_KEY: str
    FMP_API_KEY: str
    TAVILY_API_KEY: str

    # Comma-separated list of frontend origins allowed by CORS
    CORS_ORIGINS: str = "http://localhost:3000"

    # Rate limits: max requests per window (in-memory, per API process)
    RATE_LIMIT_LOGIN: int = 10
    RATE_LIMIT_LOGIN_WINDOW_SECONDS: int = 300
    RATE_LIMIT_SIGNUP: int = 5
    RATE_LIMIT_SIGNUP_WINDOW_SECONDS: int = 3600
    RATE_LIMIT_CHAT: int = 30
    RATE_LIMIT_CHAT_WINDOW_SECONDS: int = 3600

    # Background analysis jobs
    JOB_WORKERS: int = 3
    MAX_ACTIVE_JOBS_PER_USER: int = 2

    # Logging
    LOG_FILE: str = "investment_analyst.log"
    LOG_MAX_BYTES: int = 5_000_000
    LOG_BACKUP_COUNT: int = 5

    model_config = SettingsConfigDict(
        env_file=".env",
        extra="ignore",
    )

    @property
    def cors_origins(self) -> list[str]:
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]


settings = Settings()
