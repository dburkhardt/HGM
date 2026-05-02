from __future__ import annotations

from fastapi import APIRouter, Request

from ..models import PerformancePoint

router = APIRouter(prefix="/api/performance", tags=["performance"])


@router.get("", response_model=list[PerformancePoint])
def performance(request: Request) -> list[PerformancePoint]:
    return request.app.state.index.performance

