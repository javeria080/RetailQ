"""
RETAILQ AI Service - Centralized Configuration
All environment variables must be accessed through this module.
"""
from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    ENVIRONMENT: str = "development"
    HOST: str = "0.0.0.0"
    PORT: int = 8001
    SERVICE_NAME: str = "retailq-ai-service"
    API_PREFIX: str = "/api/v1"

    # No built-in default: a shared secret that lives in source control is not a secret.
    # Generate one (e.g. `openssl rand -hex 32`) and put the SAME value in backend/.env
    # (AI_SERVICE_API_KEY) and ai-service/.env (INTERNAL_API_KEY).
    INTERNAL_API_KEY: str = ""
    BACKEND_BASE_URL: str = "http://localhost:5000/api/v1"

    LOG_LEVEL: str = "INFO"

    # Comma-separated browser origins allowed to call this service directly.
    # Empty (default) disables CORS entirely: only the Node backend calls it.
    CORS_ORIGINS: str = ""

    # IANA timezone of the store, e.g. "Asia/Karachi". Used to decide which calendar
    # day / hour a sale belongs to (sales are stored as UTC instants).
    STORE_TIMEZONE: str = "UTC"

    # ----------------------------------------------------------------
    # Database (same MySQL instance the Node backend's Prisma client
    # uses). The ai-service reads raw sales/product/customer data with
    # pandas and writes ML results back with SQLAlchemy Core, using the
    # exact table/column names Prisma generates (see prisma/schema.prisma
    # "AI INSIGHTS MODULE" section + its migration).
    # ----------------------------------------------------------------
    # No built-in default - set it in .env (see .env.example).
    DATABASE_URL: str = ""
    DB_POOL_SIZE: int = 5
    DB_POOL_RECYCLE_SECONDS: int = 280

    # ----------------------------------------------------------------
    # ML training defaults
    # ----------------------------------------------------------------
    MODEL_STORAGE_DIR: str = "app/storage/models"
    SALES_FORECAST_HORIZON_DAYS: int = 30
    INVENTORY_FORECAST_HORIZON_DAYS: int = 14
    MIN_TRAINING_ROWS: int = 20
    FORECAST_LOOKBACK_DAYS: int = 730  # history window fed to the forecasting models
    RFM_LOOKBACK_DAYS: int = 365
    RECOMMENDATION_TOP_N: int = 5
    ANOMALY_CONTAMINATION: float = 0.03

    # ----------------------------------------------------------------
    # AI Assistant (chatbot) - LangChain + FAISS + Sentence Transformers
    # ----------------------------------------------------------------
    # LLM used to phrase the final natural-language answer. If
    # OPENAI_API_KEY is not set, the assistant falls back to a
    # deterministic template responder (see app/assistant/llm.py) so
    # the chatbot still works end-to-end without any paid API key —
    # only the phrasing is less conversational, the data is identical.
    OPENAI_API_KEY: str = ""
    OPENAI_MODEL: str = "gpt-4o-mini"
    OPENAI_TEMPERATURE: float = 0.2

    # Sentence-Transformers model used for both the FAISS intent router
    # (question -> which DB tool to call) and the RAG fallback index
    # (business insights / forecasts semantic search).
    ASSISTANT_EMBEDDING_MODEL: str = "sentence-transformers/all-MiniLM-L6-v2"
    ASSISTANT_INTENT_CONFIDENCE_THRESHOLD: float = 0.35
    ASSISTANT_RAG_TOP_K: int = 4
    ASSISTANT_INSIGHTS_CACHE_SECONDS: int = 300
    ASSISTANT_MAX_HISTORY_TURNS: int = 6

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    @field_validator("DATABASE_URL", mode="before")
    @classmethod
    def _normalize_database_url(cls, value):
        if not isinstance(value, str):
            return value
        cleaned = value.strip()
        # Guard against accidentally exporting a full `DATABASE_URL=...` line from backend/.env
        if cleaned.startswith("DATABASE_URL="):
            cleaned = cleaned[len("DATABASE_URL="):].strip()
        if (cleaned.startswith('"') and cleaned.endswith('"')) or (
            cleaned.startswith("'") and cleaned.endswith("'")
        ):
            cleaned = cleaned[1:-1].strip()
        if cleaned.startswith("mysql://"):
            cleaned = "mysql+pymysql://" + cleaned[len("mysql://"):]
        return cleaned

    @property
    def cors_origins_list(self):
        return [o.strip() for o in self.CORS_ORIGINS.split(",") if o.strip()]

    @property
    def is_production(self) -> bool:
        return self.ENVIRONMENT.lower() == "production"


settings = Settings()
