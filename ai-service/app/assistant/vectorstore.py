"""
RETAILQ AI Assistant - Vector Store (FAISS + Sentence Transformers)
Two responsibilities, both backed by the same embedding model:

1. IntentRouter — semantic "which DB tool answers this question?"
   classifier. A small FAISS index is built from several example
   phrasings per tool (see EXAMPLE_UTTERANCES below); the incoming
   question is embedded and matched against it via similarity search,
   which is far more robust than keyword matching for a chat UI where
   users phrase things differently ("how are we doing today" vs.
   "today's sales" should both hit `today_sales`).

2. InsightRetriever — RAG fallback. When no tool matches confidently
   (an open-ended question like "how is the business doing overall?"),
   the latest BusinessInsight/Forecast rows are embedded and the most
   relevant ones are retrieved as grounding context for the LLM.

Both degrade gracefully to a deterministic non-embedding fallback if
`langchain-community` / `sentence-transformers` / `faiss-cpu` aren't
installed or the embedding model can't be downloaded (no internet in
some deployment environments) — the assistant still answers every
supported business question correctly, just via keyword routing
instead of semantic similarity.
"""
from __future__ import annotations

import threading
import time

from app.config import settings
from app.logger import logger
from app.assistant.tools import TOOL_DESCRIPTIONS
from app.db import read_sql_df

EMBEDDINGS_AVAILABLE = True
try:
    from langchain_community.embeddings import HuggingFaceEmbeddings
    from langchain_community.vectorstores import FAISS
    from langchain_core.documents import Document
except Exception as exc:  # pragma: no cover - depends on optional install
    EMBEDDINGS_AVAILABLE = False
    logger.warning(
        f"[assistant] LangChain/FAISS embedding stack unavailable ({exc}); "
        "falling back to keyword-based intent routing and retrieval."
    )

# Several example phrasings per tool so the FAISS index can match
# differently-worded questions to the right tool.
EXAMPLE_UTTERANCES: dict[str, list[str]] = {
    "today_sales": [
        "What are today's sales?",
        "How much have we sold today?",
        "Show me today's revenue",
        "How is the store doing today?",
        "Total sales for today",
    ],
    "weekly_revenue": [
        "What is this week's revenue?",
        "Show weekly revenue",
        "How much did we earn in the last 7 days?",
        "Revenue for the past week",
        "Sales trend this week",
    ],
    "low_stock": [
        "Which products are low on stock?",
        "Show low stock products",
        "What needs to be restocked?",
        "Products below reorder level",
        "Inventory running low",
    ],
    "top_customers": [
        "Who are our top customers?",
        "Show best customers by spend",
        "Which customers spend the most?",
        "Top spending customers",
        "Most loyal customers",
    ],
    "best_selling": [
        "What are the best selling products?",
        "Show top products by sales",
        "Which products sell the most?",
        "Most popular products",
        "Best performing products this month",
    ],
    "inventory_status": [
        "What is our inventory status?",
        "How is our stock overall?",
        "Give me an inventory summary",
        "Total inventory value",
        "How many products are out of stock?",
    ],
    "forecast": [
        "What is the sales forecast?",
        "Show me the demand forecast",
        "Predict next month's revenue",
        "What do we expect to sell?",
        "Forecast for a product",
    ],
    "business_insights": [
        "Show me business insights",
        "What insights do we have?",
        "Any trends I should know about?",
        "Give me a business analysis",
        "What's happening in the business?",
    ],
    "sales_anomalies": [
        "Are there any sales anomalies?",
        "Show flagged suspicious transactions",
        "Any unusual sales to review?",
        "Check anomaly detection results",
    ],
    "customer_segments": [
        "Show customer segments",
        "How are customers segmented?",
        "How many champions or loyal customers do we have?",
        "Customer RFM segmentation breakdown",
    ],
    "product_recommendations": [
        "Show product recommendations",
        "Which products are bought together?",
        "Best cross-sell product pairs",
        "Recommended bundle items",
    ],
    "model_status": [
        "What is the AI model accuracy?",
        "Show ML model training status",
        "Which forecasting model was selected?",
        "Check model registry WAPE and MAE",
    ],
}


# The API handlers run in a worker threadpool (see api/v1/*.py), so two
# requests can reach these lazy singletons at the same moment. The locks
# guarantee the (slow) embedding model / FAISS index is built only once.
_ROUTER_LOCK = threading.Lock()
_RETRIEVER_LOCK = threading.Lock()
_EMBEDDINGS_LOCK = threading.Lock()
_SHARED_EMBEDDINGS = None


def get_shared_embeddings():
    global _SHARED_EMBEDDINGS
    if not EMBEDDINGS_AVAILABLE:
        return None
    if _SHARED_EMBEDDINGS is None:
        with _EMBEDDINGS_LOCK:
            if _SHARED_EMBEDDINGS is None:
                _SHARED_EMBEDDINGS = HuggingFaceEmbeddings(model_name=settings.ASSISTANT_EMBEDDING_MODEL)
    return _SHARED_EMBEDDINGS


class IntentRouter:
    _instance: "IntentRouter | None" = None

    def __init__(self):
        self.store = None
        if EMBEDDINGS_AVAILABLE:
            try:
                embeddings = get_shared_embeddings()
                texts, metadatas = [], []
                for tool_name, phrasings in EXAMPLE_UTTERANCES.items():
                    for phrase in phrasings:
                        texts.append(phrase)
                        metadatas.append({"tool": tool_name})
                self.store = FAISS.from_texts(texts, embeddings, metadatas=metadatas)
                logger.info("[assistant] FAISS intent router built successfully")
            except Exception as exc:  # pragma: no cover
                logger.warning(f"[assistant] Failed to build FAISS intent router: {exc}")
                self.store = None

    @classmethod
    def instance(cls) -> "IntentRouter":
        if cls._instance is None:
            with _ROUTER_LOCK:
                if cls._instance is None:
                    cls._instance = cls()
        return cls._instance

    def route(self, question: str) -> tuple[str | None, float]:
        """Returns (tool_name, confidence 0..1). tool_name is None if
        nothing matches with enough confidence."""
        if self.store is not None:
            try:
                results = self.store.similarity_search_with_relevance_scores(question, k=1)
                if results:
                    doc, score = results[0]
                    return doc.metadata["tool"], float(max(0.0, min(1.0, score)))
            except Exception as exc:  # pragma: no cover
                logger.warning(f"[assistant] FAISS similarity search failed, using keyword fallback: {exc}")

        return self._keyword_route(question)

    @staticmethod
    def _keyword_route(question: str) -> tuple[str | None, float]:
        q = question.lower()
        keyword_map = {
            "today_sales": ["today", "today's sales", "sales today"],
            "weekly_revenue": ["week", "weekly", "7 days", "seven days"],
            "low_stock": ["low stock", "reorder", "restock", "running low", "running out"],
            "top_customers": ["top customer", "best customer", "loyal customer", "biggest spender"],
            "best_selling": ["best selling", "best-selling", "top product", "popular product", "most sold"],
            "inventory_status": ["inventory status", "stock status", "inventory health", "inventory value", "how much stock"],
            "forecast": ["forecast", "predict", "prediction", "projection", "expect to sell"],
            "business_insights": ["insight", "trend", "business analysis", "how is the business"],
            "sales_anomalies": ["anomaly", "anomalies", "unusual sale", "suspicious", "flagged sale"],
            "customer_segments": ["segment", "rfm", "champions", "loyal customers", "at risk"],
            "product_recommendations": ["recommend", "bought together", "bundle", "cross-sell"],
            "model_status": ["model status", "accuracy", "wape", "mae", "model registry", "prophet", "xgboost"],
        }
        best_tool, best_hits = None, 0
        for tool_name, keywords in keyword_map.items():
            hits = sum(1 for kw in keywords if kw in q)
            if hits > best_hits:
                best_tool, best_hits = tool_name, hits
        if best_tool is None:
            return None, 0.0
        # Coarse confidence proxy: any keyword hit is treated as a
        # confident match since these phrases are fairly unambiguous.
        return best_tool, 0.6


class InsightRetriever:
    """RAG fallback: semantic search over the latest BusinessInsight
    and Forecast rows, refreshed on a short TTL so newly generated
    insights show up without restarting the service."""

    _instance: "InsightRetriever | None" = None

    def __init__(self):
        self._store = None
        self._docs_cache: list = []
        self._built_at = 0.0
        self._refresh_lock = threading.Lock()

    @classmethod
    def instance(cls) -> "InsightRetriever":
        if cls._instance is None:
            with _RETRIEVER_LOCK:
                if cls._instance is None:
                    cls._instance = cls()
        return cls._instance

    def _load_documents(self):
        insights_df = read_sql_df(
            "SELECT title, description, type, generated_at FROM business_insights "
            "ORDER BY generated_at DESC LIMIT 20"
        )
        sales_fc_df = read_sql_df(
            "SELECT f.type, f.predicted_value, f.confidence_score, f.period_start, f.period_end, "
            "NULL AS product_name FROM forecasts f WHERE f.type = 'SALES_FORECAST' "
            "ORDER BY f.period_start ASC LIMIT 10"
        )
        inv_fc_df = read_sql_df(
            "SELECT f.type, f.predicted_value, f.confidence_score, f.period_start, f.period_end, "
            "p.name AS product_name FROM forecasts f LEFT JOIN products p ON p.id = f.product_id "
            "WHERE f.type != 'SALES_FORECAST' ORDER BY f.generated_at DESC LIMIT 15"
        )

        docs = []
        for _, row in insights_df.iterrows():
            text = f"[Business Insight - {row['type']}] {row['title']}: {row['description']}"
            docs.append({"text": text, "metadata": {"source": "business_insights"}})

        for frame in (sales_fc_df, inv_fc_df):
            for _, row in frame.iterrows():
                product = f" for {row['product_name']}" if row.get("product_name") else ""
                text = (
                    f"[Forecast - {row['type']}]{product} predicted value "
                    f"{float(row['predicted_value']):,.2f} for period {row['period_start']} to "
                    f"{row['period_end']} (confidence {float(row['confidence_score']):.0f}%)."
                )
                docs.append({"text": text, "metadata": {"source": "forecasts"}})

        return docs

    def _is_fresh(self) -> bool:
        age = time.time() - self._built_at
        return age < settings.ASSISTANT_INSIGHTS_CACHE_SECONDS and (self._store is not None or bool(self._docs_cache))

    def _ensure_fresh(self):
        if self._is_fresh():
            return

        with self._refresh_lock:
            # Another request may have refreshed while we waited for the lock.
            if self._is_fresh():
                return

            raw_docs = self._load_documents()
            store = None

            if EMBEDDINGS_AVAILABLE and raw_docs:
                try:
                    embeddings = get_shared_embeddings()
                    documents = [Document(page_content=d["text"], metadata=d["metadata"]) for d in raw_docs]
                    store = FAISS.from_documents(documents, embeddings)
                except Exception as exc:  # pragma: no cover
                    logger.warning(f"[assistant] Failed to build insight RAG index: {exc}")
                    store = None

            # Publish the new state only once it is fully built, so readers
            # never observe a half-refreshed cache.
            self._store = store
            self._docs_cache = raw_docs
            self._built_at = time.time()

    def retrieve(self, question: str, k: int | None = None) -> list[str]:
        k = k or settings.ASSISTANT_RAG_TOP_K
        self._ensure_fresh()

        if self._store is not None:
            try:
                results = self._store.similarity_search(question, k=k)
                return [r.page_content for r in results]
            except Exception as exc:  # pragma: no cover
                logger.warning(f"[assistant] RAG similarity search failed, using recency fallback: {exc}")

        # Fallback: no embeddings available — just return the most
        # recent items (still grounded in real data, just not
        # semantically ranked).
        return [d["text"] for d in self._docs_cache[:k]]


def available_tools_description() -> str:
    return "\n".join(f"- {name}: {desc}" for name, desc in TOOL_DESCRIPTIONS.items())
