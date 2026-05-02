from __future__ import annotations

from fastapi import APIRouter, Request

from ..models import StageSummary

router = APIRouter(prefix="/api/stages", tags=["stages"])


@router.get("", response_model=list[StageSummary])
def list_stages(request: Request) -> list[StageSummary]:
    return request.app.state.index.stages

