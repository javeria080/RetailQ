"""
RETAILQ AI Assistant - LLM Integration
Uses LangChain's ChatOpenAI when OPENAI_API_KEY is configured. If it
isn't (e.g. local development without a paid API key), falls back to
a deterministic TemplateResponder that phrases the answer directly
from the structured tool data — the assistant remains fully
functional and factually correct either way; only the fluency of the
final sentence differs.
"""
from __future__ import annotations

import threading

from app.config import settings
from app.logger import logger

_LANGCHAIN_OPENAI_AVAILABLE = True
try:
    from langchain_openai import ChatOpenAI
    from langchain_core.messages import HumanMessage, SystemMessage
except Exception as exc:  # pragma: no cover - depends on optional install
    _LANGCHAIN_OPENAI_AVAILABLE = False
    logger.warning(f"[assistant] langchain-openai unavailable ({exc}); using template responder only.")

SYSTEM_PROMPT = (
    "You are the RETAILQ AI Assistant, embedded in a retail management dashboard. "
    "You answer business questions (sales, revenue, inventory, customers, forecasts, insights) "
    "using ONLY the structured data provided to you as context — never invent numbers. "
    "Be concise, friendly, and professional. Use the store's currency symbol 'Rs.' for money. "
    "If the provided data shows there is nothing to report (e.g. no sales yet), say so plainly "
    "rather than guessing."
)


class TemplateResponder:
    """Deterministic, no-external-call fallback. Used when no LLM API
    key is configured, or if a live LLM call fails for any reason."""

    def respond(self, question: str, context: str, tool_summary: str | None) -> str:
        if tool_summary:
            return tool_summary
        if context:
            return "Here's what I found based on the latest data:\n\n" + context
        return (
            "I couldn't find data to answer that yet. Try asking about today's sales, "
            "weekly revenue, low stock products, top customers, best sellers, inventory "
            "status, forecasts, or business insights."
        )


class LlmResponder:
    def __init__(self):
        self._chat = None
        if _LANGCHAIN_OPENAI_AVAILABLE and settings.OPENAI_API_KEY:
            try:
                self._chat = ChatOpenAI(
                    model=settings.OPENAI_MODEL,
                    temperature=settings.OPENAI_TEMPERATURE,
                    api_key=settings.OPENAI_API_KEY,
                )
            except Exception as exc:  # pragma: no cover
                logger.warning(f"[assistant] Failed to initialize ChatOpenAI: {exc}")
                self._chat = None

        self._template = TemplateResponder()

    @property
    def is_llm_backed(self) -> bool:
        return self._chat is not None

    def respond(self, question: str, context: str, tool_summary: str | None = None) -> str:
        if self._chat is None:
            return self._template.respond(question, context, tool_summary)

        try:
            user_prompt = (
                f"User question: {question}\n\n"
                f"Data retrieved from the RETAILQ database (this is the ONLY source of truth "
                f"— do not add numbers that aren't here):\n{context or tool_summary or 'No data found.'}\n\n"
                "Answer the user's question in 2-4 sentences, grounded strictly in the data above."
            )
            messages = [SystemMessage(content=SYSTEM_PROMPT), HumanMessage(content=user_prompt)]
            result = self._chat.invoke(messages)
            text = getattr(result, "content", None)
            return text.strip() if text else self._template.respond(question, context, tool_summary)
        except Exception as exc:  # pragma: no cover
            logger.warning(f"[assistant] LLM call failed, using template fallback: {exc}")
            return self._template.respond(question, context, tool_summary)


_responder: LlmResponder | None = None
_responder_lock = threading.Lock()


def get_responder() -> LlmResponder:
    """Lazy singleton. Locked because request handlers run in a worker
    threadpool, so two first requests could otherwise both construct it."""
    global _responder
    if _responder is None:
        with _responder_lock:
            if _responder is None:
                _responder = LlmResponder()
    return _responder
