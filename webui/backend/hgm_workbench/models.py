from __future__ import annotations

from pathlib import Path
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict


class WorkbenchModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class ArchiveSummary(WorkbenchModel):
    archive_dir: str
    tarball_path: str | None = None
    verified_artifacts: int
    estimated_billable_usd: float
    run_count: int
    best_run_id: str | None = None
    best_commit_id: str | None = None
    best_mean_utility: float | None = None
    best_num_evals: int | None = None
    generated_at: str | None = None
    warnings: list[str] = []


class StageSummary(WorkbenchModel):
    label: str
    run_id: str | None = None
    description: str
    seed: int | None = None
    planned_evals: int | None = None
    actual_evals: int | None = None
    max_workers: int | None = None
    started_at: str | None = None
    returncode: int | None = None
    command: list[str] = []
    output_dir: str | None = None
    caveats: list[str] = []


class PerformancePoint(WorkbenchModel):
    run_id: str
    stage_label: str
    checkpoint_index: int
    n_task_evals: int
    node_count: int
    total_node_evals: int
    best_commit_id: str | None = None
    best_parent_id: int | None = None
    best_mean_utility: float | None = None
    best_num_evals: int | None = None
    low_confidence: bool = False
    partial_stage: bool = False


class LineageNode(WorkbenchModel):
    id: int
    parent_id: int | None = None
    commit_id: str
    mean_utility: float | None = None
    num_evals: int
    low_confidence: bool
    selected_best: bool = False
    robust_candidate: bool = False
    source: Literal["archive", "local_output"] = "archive"


class LineageEdge(WorkbenchModel):
    source: int
    target: int


class LineageGraph(WorkbenchModel):
    run_id: str
    stage_label: str
    n_task_evals: int
    nodes: list[LineageNode]
    edges: list[LineageEdge]


class DiffSummary(WorkbenchModel):
    available: bool
    source: Literal["archive", "local_output", "missing"] = "missing"
    path: str | None = None
    files_changed: list[str] = []
    additions: int = 0
    deletions: int = 0
    raw: str | None = None


class NodeDetail(WorkbenchModel):
    run_id: str
    stage_label: str
    commit_id: str
    node_id: int | None = None
    parent_id: int | None = None
    children: list[int] = []
    mean_utility: float | None = None
    num_evals: int = 0
    low_confidence: bool = False
    selected_best: bool = False
    robust_candidate: bool = False
    artifact_paths: dict[str, str] = {}
    diff: DiffSummary = DiffSummary(available=False)


class FailureEvent(WorkbenchModel):
    stage_label: str | None = None
    category: str
    message: str
    path: str
    line_number: int | None = None
    severity: Literal["info", "warning", "error"] = "warning"


class ArchiveFile(WorkbenchModel):
    path: str
    size_bytes: int
    sha256: str | None = None
    kind: Literal["text", "binary", "large"] = "text"


class ArchiveIndex(WorkbenchModel):
    summary: ArchiveSummary
    stages: list[StageSummary]
    performance: list[PerformancePoint]
    lineage: dict[str, LineageGraph]
    nodes: dict[str, NodeDetail]
    failures: list[FailureEvent]
    files: list[ArchiveFile]


def path_to_str(path: Path | None) -> str | None:
    return str(path) if path is not None else None

