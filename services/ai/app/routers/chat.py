from typing import Literal

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from ..rag.answer import answer
from ..security import require_internal_key

router = APIRouter(prefix="/chat", dependencies=[Depends(require_internal_key)])


class Turn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(max_length=4000)


class ChatBody(BaseModel):
    org_id: str = Field(min_length=1, max_length=64)
    question: str = Field(min_length=1, max_length=1000)
    history: list[Turn] = Field(default_factory=list, max_length=20)


@router.post("")
def chat(body: ChatBody):
    return answer(body.org_id, body.question, [t.model_dump() for t in body.history])