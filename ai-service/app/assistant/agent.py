"""
RETAILQ AI Assistant - Agent Orchestrator
Ties together the pieces in this package:

  question -> IntentRouter (FAISS + Sentence Transformers)
            -> best-matching DB tool (tools.py) if confidence is high
               enough, else InsightRetriever RAG fallback
            -> LlmResponder (LangChain ChatOpenAI, or template
               fallback) phrases the final natural-language answer,
               strictly grounded in the retrieved/queried data.

Deterministic SQL tools (rather than letting an LLM freely write
SQL or pick tools via a ReAct loop) are used on purpose: for numbers
like "today's revenue" correctness matters more than flexibility, so
the LLM's role here is answer *phrasing*, never computation.
"""
from __future__ import annotations

import json
import re

from app.logger import logger
from app.assistant.tools import TOOL_REGISTRY
from app.assistant.vectorstore import IntentRouter, InsightRetriever
from app.assistant.llm import get_responder
from app.config import settings

TEMPORAL_PHRASES = {
    "today", "tomorrow", "yesterday", "this week", "next week", "last week",
    "this month", "next month", "last month", "this year", "next year",
    "7 days", "14 days", "30 days", "the store", "all products", "sales", "revenue",
}


def _extract_product_name(question: str) -> str | None:
    """Pulls a product name from phrasings like "forecast for Cola", ignoring
    time-horizon phrases like "forecast for next month"."""
    match = re.search(r"for ([a-zA-Z0-9 \-]{2,40})\??$", question.strip())
    if match:
        candidate = match.group(1).strip()
        if candidate.lower() in TEMPORAL_PHRASES or re.match(r"^(next|this|last)\s+\d*\s*(day|week|month|year)s?$", candidate.lower()):
            return None
        return candidate
    return None


def _build_tool_args(tool_name: str, question: str) -> dict:
    if tool_name == "forecast":
        return {"product_name": _extract_product_name(question)}
    return {}


CASHIER_BLOCKED_INTENTS = {
    "forecast",
    "business_insights",
    "sales_anomalies",
    "customer_segments",
    "model_status",
}
CASHIER_RESTRICTED_PATTERN = re.compile(
    r"\b(forecast|forecasts|predict|prediction|predicted|projection|projected|anomal(?:y|ies)|fraud|segment|segments|segmentation|rfm|silhouette|model accuracy|ml model|retrain|business insight|executive insight|overstock insight)\b",
    re.IGNORECASE,
)
CASHIER_SCOPE_ANSWER = (
    "Sales forecasts, anomaly reviews, customer segmentation, ML model diagnostics, and "
    "executive business insights are restricted to Managers and Administrators. "
    "As a Cashier, I can help you with Today's Sales, Weekly Revenue, Low Stock Products, "
    "Inventory Status, and Best-Selling Products."
)


def answer_question(question: str, user_context: dict | None = None) -> dict:
    """
    Returns:
        {
          "answer": str,               # natural-language answer
          "intent": str,                # matched tool name, or "general"
          "confidence": float,           # 0..1 routing confidence
          "data": dict,                   # structured data backing the answer
          "sources": list[str],            # "database" | "business_insights" | "forecasts"
          "llmBacked": bool,                 # whether a real LLM phrased the answer
        }
    """
    question = (question or "").strip()
    user_context = user_context or {}
    is_cashier = str(user_context.get("role") or "").upper() == "CASHIER"

    if not question:
        return {
            "answer": "Please ask me something — e.g. \"What are today's sales?\" or \"Show low stock products\".",
            "intent": "empty",
            "confidence": 0.0,
            "data": {},
            "sources": [],
            "llmBacked": False,
        }

    if is_cashier and CASHIER_RESTRICTED_PATTERN.search(question):
        return {
            "answer": CASHIER_SCOPE_ANSWER,
            "intent": "restricted",
            "confidence": 1.0,
            "data": {},
            "sources": [],
            "llmBacked": False,
        }

    router = IntentRouter.instance()
    tool_name, confidence = router.route(question)
    responder = get_responder()

    if tool_name and confidence >= settings.ASSISTANT_INTENT_CONFIDENCE_THRESHOLD:
        if is_cashier and tool_name in CASHIER_BLOCKED_INTENTS:
            return {
                "answer": CASHIER_SCOPE_ANSWER,
                "intent": "restricted",
                "confidence": confidence,
                "data": {},
                "sources": [],
                "llmBacked": False,
            }
        try:
            tool_fn = TOOL_REGISTRY[tool_name]
            raw_data = tool_fn(**_build_tool_args(tool_name, question))
        except Exception as exc:
            logger.error(f"[assistant] Tool '{tool_name}' failed: {exc}")
            return {
                "answer": "I ran into an issue fetching that data. Please try again in a moment.",
                "intent": tool_name,
                "confidence": confidence,
                "data": {},
                "sources": [],
                "llmBacked": False,
            }

        summary = raw_data.get("summary", "")
        context = f"{summary}\nStructured data: {json.dumps(raw_data, default=str)[:2200]}"
        answer = responder.respond(question, context=context, tool_summary=summary)

        return {
            "answer": answer,
            "intent": tool_name,
            "confidence": confidence,
            "data": raw_data,
            "sources": ["database"],
            "llmBacked": responder.is_llm_backed,
        }

    if is_cashier:
        return {
            "answer": (
                "I can answer Cashier floor questions such as Today's Sales, Weekly Revenue, "
                "Low Stock Products, Inventory Status, and Best-Selling Products."
            ),
            "intent": "general",
            "confidence": confidence,
            "data": {},
            "sources": [],
            "llmBacked": False,
        }

    # No confident tool match: fall back to RAG over business insights
    # + forecasts so the assistant can still ground open-ended
    # questions ("how's the business doing overall?") in real data.
    retriever = InsightRetriever.instance()
    documents = retriever.retrieve(question)
    context = "\n".join(f"- {d}" for d in documents)
    answer = responder.respond(question, context=context, tool_summary=None)

    return {
        "answer": answer,
        "intent": "general",
        "confidence": confidence,
        "data": {"retrieved": documents},
        "sources": ["business_insights", "forecasts"] if documents else [],
        "llmBacked": responder.is_llm_backed,
    }
