from __future__ import annotations

from fastapi import APIRouter, HTTPException, Request

from ..models import DiffSummary, NodeDetail

router = APIRouter(prefix="/api/nodes", tags=["nodes"])


@router.get("/{run_id}/{commit_id}", response_model=NodeDetail)
def node_detail(request: Request, run_id: str, commit_id: str) -> NodeDetail:
    key = f"{run_id}:{commit_id}"
    detail = request.app.state.index.nodes.get(key)
    if detail is None:
        raise HTTPException(status_code=404, detail="Node not found")
    return detail


@router.get("/{run_id}/{commit_id}/diff", response_model=DiffSummary)
def node_diff(request: Request, run_id: str, commit_id: str) -> DiffSummary:
    key = f"{run_id}:{commit_id}"
    detail = request.app.state.index.nodes.get(key)
    if detail is None:
        raise HTTPException(status_code=404, detail="Node not found")
    return detail.diff

