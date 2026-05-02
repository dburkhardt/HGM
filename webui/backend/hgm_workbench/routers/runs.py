from __future__ import annotations

from collections import defaultdict
from statistics import mean, median

from fastapi import APIRouter, HTTPException, Request

from ..models import (
    AggregatePoint,
    AggregateSeries,
    RegistryRunSummary,
    RunGroupSummary,
    RunMetrics,
    SavedView,
)

router = APIRouter(prefix="/api", tags=["runs"])


def _stage_for_run(request: Request, archive_run_id: str):
    return next((stage for stage in request.app.state.index.stages if stage.run_id == archive_run_id), None)


def _metrics_for_run(request: Request, archive_run_id: str) -> RunMetrics:
    index = request.app.state.index
    graph = index.lineage.get(archive_run_id)
    stage = _stage_for_run(request, archive_run_id)
    points = [point for point in index.performance if point.run_id == archive_run_id]
    stage_label = stage.label if stage else (graph.stage_label if graph else None)
    failures = [failure for failure in index.failures if failure.stage_label == stage_label]
    best_point = next((point for point in reversed(points) if point.best_mean_utility is not None), None)
    partial = bool(stage and stage.actual_evals and stage.planned_evals and stage.actual_evals < stage.planned_evals)
    return RunMetrics(
        actual_evals=stage.actual_evals if stage else (graph.n_task_evals if graph else 0),
        planned_evals=stage.planned_evals if stage else None,
        estimated_billable_usd=0.0,
        best_commit_id=best_point.best_commit_id if best_point else None,
        best_mean_utility=best_point.best_mean_utility if best_point else None,
        best_num_evals=best_point.best_num_evals if best_point else None,
        low_confidence=bool(best_point and best_point.low_confidence),
        failure_count=len(failures),
        artifact_count=len(index.files),
        partial=partial,
        warnings=stage.caveats if stage else [],
    )


def _run_summaries(request: Request) -> list[RegistryRunSummary]:
    return [
        RegistryRunSummary(run=run, metrics=_metrics_for_run(request, run.archive_run_id))
        for run in request.app.state.registry.runs
    ]


def _group_display_name(group: str) -> str:
    return group.title()


@router.get("/runs", response_model=list[RegistryRunSummary])
def list_runs(request: Request) -> list[RegistryRunSummary]:
    return _run_summaries(request)


@router.get("/runs/{run_id}", response_model=RegistryRunSummary)
def get_run(request: Request, run_id: str) -> RegistryRunSummary:
    for summary in _run_summaries(request):
        if summary.run.id == run_id:
            return summary
    raise HTTPException(status_code=404, detail="Run not found")


@router.get("/run-groups", response_model=list[RunGroupSummary])
def list_run_groups(request: Request) -> list[RunGroupSummary]:
    groups: dict[str, list[RegistryRunSummary]] = defaultdict(list)
    for summary in _run_summaries(request):
        groups[summary.run.group or "ungrouped"].append(summary)

    output = []
    for group, summaries in sorted(groups.items()):
        scores = [item.metrics.best_mean_utility for item in summaries if item.metrics.best_mean_utility is not None]
        output.append(
            RunGroupSummary(
                group=group,
                display_name=_group_display_name(group),
                run_count=len(summaries),
                actual_evals=sum(item.metrics.actual_evals for item in summaries),
                estimated_billable_usd=sum(item.metrics.estimated_billable_usd for item in summaries),
                best_score_max=max(scores) if scores else None,
                failure_count=sum(item.metrics.failure_count for item in summaries),
            )
        )
    return output


@router.get("/views", response_model=list[SavedView])
def list_views(request: Request) -> list[SavedView]:
    return request.app.state.registry.views


@router.get("/views/{view_id}/aggregate", response_model=AggregateSeries)
def aggregate_view(request: Request, view_id: str) -> AggregateSeries:
    view = next((view for view in request.app.state.registry.views if view.id == view_id), None)
    if view is None:
        raise HTTPException(status_code=404, detail="View not found")

    run_ids = {
        run.archive_run_id
        for run in request.app.state.registry.runs
        if (not view.filter.group or run.group == view.filter.group)
        and (not view.filter.job_type or run.job_type == view.filter.job_type)
        and (not view.filter.run_ids or run.id in view.filter.run_ids)
    }
    buckets: dict[int, list[float]] = defaultdict(list)
    for point in request.app.state.index.performance:
        if point.run_id not in run_ids or point.best_mean_utility is None:
            continue
        buckets[point.n_task_evals].append(point.best_mean_utility)

    def aggregate(values: list[float]) -> float | None:
        if not values:
            return None
        if view.aggregate.function == "min":
            return min(values)
        if view.aggregate.function == "max":
            return max(values)
        if view.aggregate.function == "median":
            return float(median(values))
        if view.aggregate.function == "sum":
            return sum(values)
        if view.aggregate.function == "samples":
            return float(len(values))
        return float(mean(values))

    return AggregateSeries(
        view_id=view.id,
        group=view.filter.group,
        function=view.aggregate.function,
        points=[
            AggregatePoint(x=x, value=aggregate(values), samples=len(values), minimum=min(values), maximum=max(values))
            for x, values in sorted(buckets.items())
        ],
    )
