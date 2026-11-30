"""
RETAILQ AI Service - AI Assistant (Chatbot) Routes
Internal-only (X-Internal-Api-Key), called by the Node backend's
backend/src/modules/ai-assistant module, which is the endpoint the
authenticated frontend actually talks to.
"""
from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from app.core.security import require_internal_api_key
from app.assistant.agent import answer_question

router = APIRouter(dependencies=[Depends(require_internal_api_key)])

# NOTE (concurrency): the ML handlers below are plain `def`, not `async def`,
# on purpose. Prophet / XGBoost / KMeans / IsolationForest / FAISS /
# embeddings / the OpenAI call are all blocking, CPU- or network-bound
# calls. FastAPI/Starlette runs a plain `def` handler in its worker
# threadpool, so a long training job no longer freezes the event loop
# (and with it /health and every other request). Do not turn these back
# into `async def` unless the body is wrapped in `run_in_threadpool`.


class ChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=1000)
    userRole: str | None = None
    userName: str | None = None


@router.post("/chat")
def chat(payload: ChatRequest):
    result = answer_question(
        payload.message,
        user_context={"role": payload.userRole, "name": payload.userName},
    )
    return {"success": True, "statusCode": 200, "message": "OK", "data": result}
