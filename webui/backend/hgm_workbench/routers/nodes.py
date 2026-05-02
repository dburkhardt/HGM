from __future__ import annotations

from fastapi import APIRouter, HTTPException, Request

from ..models import DiffSummary, NodeDetail, NodeSourceContent, NodeSourceSummary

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


@router.get("/{run_id}/{commit_id}/source", response_model=NodeSourceSummary)
def node_source(request: Request, run_id: str, commit_id: str) -> NodeSourceSummary:
    return request.app.state.source_snapshots.summary(run_id, commit_id)


@router.get("/{run_id}/{commit_id}/source/file", response_model=NodeSourceContent)
def node_source_file(request: Request, run_id: str, commit_id: str, path: str) -> NodeSourceContent:
    return request.app.state.source_snapshots.content(run_id, commit_id, path)
