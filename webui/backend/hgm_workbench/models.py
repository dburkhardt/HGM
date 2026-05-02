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


class NodeSourceFile(WorkbenchModel):
    path: str
    name: str
    size_bytes: int
    kind: Literal["text", "binary", "large"] = "text"
    language: str | None = None


class NodeSourceSummary(WorkbenchModel):
    run_id: str
    commit_id: str
    root_path: str
    applied: bool
    error: str | None = None
    files: list[NodeSourceFile]


class NodeSourceContent(WorkbenchModel):
    path: str
    size_bytes: int
    kind: Literal["text", "binary", "large"] = "text"
    language: str | None = None
    content: str | None = None
    truncated: bool = False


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


class RunConfig(WorkbenchModel):
    self_improve_llm: str
    diagnose_llm: str
    downstream_llm: str
    task_subset: str
    alpha: float
    beta: float
    cool_down: bool
    seed: int | None = None
    planned_evals: int | None = None
    max_workers: int | None = None


class RegistryRun(WorkbenchModel):
    id: str
    codename: str
    display_name: str
    group: str | None = None
    job_type: str | None = None
    status: str = "completed"
    tags: list[str] = []
    notes: str = ""
    archive_dir: str
    archive_run_id: str
    output_dir: str | None = None
    created_at: str | None = None
    config: RunConfig


class SavedViewFilter(WorkbenchModel):
    group: str | None = None
    job_type: str | None = None
    tags: list[str] = []
    run_ids: list[str] = []


class SavedViewAggregate(WorkbenchModel):
    x: str = "n_task_evals"
    y: str = "best_mean_utility"
    function: str = "mean"
    range: str = "minmax"


class SavedView(WorkbenchModel):
    id: str
    display_name: str
    filter: SavedViewFilter
    aggregate: SavedViewAggregate


class RegistryDocument(WorkbenchModel):
    schema_version: int
    runs: list[RegistryRun]
    views: list[SavedView] = []


class RunMetrics(WorkbenchModel):
    actual_evals: int = 0
    planned_evals: int | None = None
    estimated_billable_usd: float = 0.0
    best_commit_id: str | None = None
    best_mean_utility: float | None = None
    best_num_evals: int | None = None
    low_confidence: bool = False
    failure_count: int = 0
    artifact_count: int = 0
    partial: bool = False
    warnings: list[str] = []


class RegistryRunSummary(WorkbenchModel):
    run: RegistryRun
    metrics: RunMetrics


class RunGroupSummary(WorkbenchModel):
    group: str
    display_name: str
    run_count: int
    actual_evals: int
    estimated_billable_usd: float
    best_score_max: float | None = None
    failure_count: int


class AggregatePoint(WorkbenchModel):
    x: int
    value: float | None
    samples: int
    minimum: float | None = None
    maximum: float | None = None


class AggregateSeries(WorkbenchModel):
    view_id: str
    group: str | None = None
    function: str
    points: list[AggregatePoint]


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
