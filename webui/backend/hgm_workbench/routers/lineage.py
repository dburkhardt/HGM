from __future__ import annotations

from fastapi import APIRouter, HTTPException, Request

from ..models import LineageGraph

router = APIRouter(prefix="/api/lineage", tags=["lineage"])


@router.get("", response_model=list[str])
def list_lineage_runs(request: Request) -> list[str]:
    return sorted(request.app.state.index.lineage)


@router.get("/{run_id}", response_model=LineageGraph)
def lineage(request: Request, run_id: str) -> LineageGraph:
    graph = request.app.state.index.lineage.get(run_id)
    if graph is None:
        raise HTTPException(status_code=404, detail="Run not found")
    return graph

