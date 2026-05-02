from __future__ import annotations

from fastapi import APIRouter, Request

from ..models import FailureEvent

router = APIRouter(prefix="/api/failures", tags=["failures"])


@router.get("", response_model=list[FailureEvent])
def failures(request: Request) -> list[FailureEvent]:
    return request.app.state.index.failures

