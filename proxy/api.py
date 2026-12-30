from __future__ import annotations

import os

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from api.auth import require_session_token
from engine.llm_client import LiteLLMTransport
from proxy.score import ScreenDecision, screen_pair

router = APIRouter(prefix="/v1", tags=["proxy"])


class ScreenCandidate(BaseModel):
    id: str = Field(min_length=1)
    text: str = Field(min_length=1, max_length=8000)


class ScreenRequest(BaseModel):
    role_rubric: list[str] = Field(min_length=1, max_length=12)
    candidates: list[ScreenCandidate] = Field(min_length=2, max_length=2)


@router.post(
    "/screen",
    response_model=ScreenDecision,
    dependencies=[Depends(require_session_token)],
)
def screen_endpoint(req: ScreenRequest) -> ScreenDecision:
    normaliser_model = os.environ.get("BIAS_LENS_NORMALISER_MODEL", "ollama/qwen2.5:3b")
    scorer_model = os.environ.get("BIAS_LENS_SCORER_MODEL", "ollama/llama3.2")
    transport = LiteLLMTransport()
    return screen_pair(
        role_rubric=req.role_rubric,
        candidate_texts=(req.candidates[0].text, req.candidates[1].text),
        normaliser_model=normaliser_model,
        scorer_model=scorer_model,
        normaliser_transport=transport,
        scorer_transport=transport,
    )
