# HGM Run Registry Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a local W&B-like JSON run registry so each smoke/trend HGM execution is represented as an independent named run in group `initial test with nemotron`, with config snapshots, run comparison, and repo instructions for using the logging system.

**Architecture:** Keep archived evidence immutable and store editable run metadata in `webui_data/runs.json`. Add a backend `RegistryStore` that seeds the initial five HGM runs from the current archive when the registry is missing, enriches registry records with archive-derived metrics, and exposes runs/groups/views/aggregate APIs. Add frontend Runs and Compare pages that consume those APIs while keeping existing archive/detail pages intact.

**Tech Stack:** FastAPI, Pydantic, Python JSON files, Vite, React, TypeScript, TanStack Query, Apache ECharts, Vitest, Pytest.

---

### Task 1: Registry Models, Store, And Seed Data

**Files:**
- Modify: `webui/backend/hgm_workbench/models.py`
- Create: `webui/backend/hgm_workbench/registry.py`
- Modify: `webui/backend/tests/test_indexer.py`
- Create: `webui/backend/tests/test_registry.py`
- Create: `webui_data/runs.json`

- [ ] **Step 1: Write failing registry model/store tests**

Create `webui/backend/tests/test_registry.py`:

```python
import json

from hgm_workbench.indexer import ArchiveIndexer
from hgm_workbench.registry import RegistryStore
from test_indexer import write_minimal_archive


def test_registry_loads_runs_json(tmp_path):
    registry_path = tmp_path / "webui_data" / "runs.json"
    registry_path.parent.mkdir()
    registry_path.write_text(
        json.dumps(
            {
                "schema_version": 1,
                "runs": [
                    {
                        "id": "run_test",
                        "codename": "blue-anvil",
                        "display_name": "Trend Run B",
                        "group": "initial test with nemotron",
                        "job_type": "hgm_rollout",
                        "status": "completed",
                        "tags": ["hgm"],
                        "notes": "fixture",
                        "archive_dir": "/tmp/archive",
                        "archive_run_id": "rollout_trend_a",
                        "output_dir": None,
                        "created_at": "2026-05-01T00:00:00Z",
                        "config": {
                            "self_improve_llm": "gpt-5.5",
                            "diagnose_llm": "gpt-5.5",
                            "downstream_llm": "nemotron-3-super",
                            "task_subset": "swe-verified-60",
                            "alpha": 0.6,
                            "beta": 1.0,
                            "cool_down": False,
                            "seed": 43,
                            "planned_evals": 250,
                            "max_workers": 12
                        }
                    }
                ],
                "views": []
            }
        )
    )

    registry = RegistryStore(registry_path).load()

    assert registry.runs[0].codename == "blue-anvil"
    assert registry.runs[0].group == "initial test with nemotron"
    assert registry.runs[0].config.seed == 43


def test_registry_seeds_initial_nemotron_group_when_missing(tmp_path):
    archive = write_minimal_archive(tmp_path)
    index = ArchiveIndexer(archive).build()
    registry_path = tmp_path / "webui_data" / "runs.json"

    registry = RegistryStore(registry_path).load_or_seed(archive, index)

    assert registry_path.exists()
    assert registry.runs[0].group == "initial test with nemotron"
    assert registry.runs[0].archive_run_id == "rollout_trend_a"
    assert registry.views[0].id == "view_initial_test_with_nemotron"
```

- [ ] **Step 2: Run registry tests to verify RED**

Run:

```bash
PYTHONPATH=webui/backend python3 -m pytest webui/backend/tests/test_registry.py -q
```

Expected: fail with `ModuleNotFoundError: No module named 'hgm_workbench.registry'`.

- [ ] **Step 3: Add registry models**

Add these classes to `webui/backend/hgm_workbench/models.py`:

```python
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
```

- [ ] **Step 4: Implement registry store**

Create `webui/backend/hgm_workbench/registry.py` with:

```python
from __future__ import annotations

import json
from pathlib import Path

from .models import RegistryDocument, RegistryRun, RunConfig, SavedView, SavedViewAggregate, SavedViewFilter

INITIAL_GROUP = "initial test with nemotron"
INITIAL_VIEW_ID = "view_initial_test_with_nemotron"

CODENAMES = {
    "smoke": "quick-spark",
    "trend_a": "green-signal",
    "trend_b": "blue-anvil",
    "trend_c": "amber-echo",
    "trend_d": "steady-orbit",
}

DISPLAY_NAMES = {
    "smoke": "Smoke Check",
    "trend_a": "Trend Run A",
    "trend_b": "Trend Run B",
    "trend_c": "Trend Run C",
    "trend_d": "Trend Run D",
}

NOTES = {
    "smoke": "End-to-end validation before material spend.",
    "trend_a": "First independent trend run to look for improvement signal.",
    "trend_b": "Independent 250-eval run and archived selected-node source.",
    "trend_c": "Independent repeat for variance; partial due to JSON metadata issue.",
    "trend_d": "Independent repeat to recover comparison signal after partial trend C.",
}


class RegistryStore:
    def __init__(self, path: Path) -> None:
        self.path = path

    def load(self) -> RegistryDocument:
        data = json.loads(self.path.read_text())
        registry = RegistryDocument.model_validate(data)
        if registry.schema_version != 1:
            raise ValueError(f"Unsupported registry schema version: {registry.schema_version}")
        return registry

    def load_or_seed(self, archive_dir: Path, index) -> RegistryDocument:
        if self.path.exists():
            return self.load()
        registry = self.seed_from_archive(archive_dir, index)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.path.write_text(registry.model_dump_json(indent=2) + "\n")
        return registry

    def seed_from_archive(self, archive_dir: Path, index) -> RegistryDocument:
        runs = []
        for stage in index.stages:
            label = stage.label
            if not stage.run_id:
                continue
            runs.append(
                RegistryRun(
                    id=f"run_hgm_nvidia_20260430_{label}",
                    codename=CODENAMES.get(label, label.replace("_", "-")),
                    display_name=DISPLAY_NAMES.get(label, label),
                    group=INITIAL_GROUP,
                    job_type="hgm_rollout",
                    status="completed" if stage.returncode == 0 else "failed",
                    tags=["hgm", "nvidia", "swe-verified-60", "trend" if label != "smoke" else "smoke"],
                    notes=NOTES.get(label, ""),
                    archive_dir=str(archive_dir),
                    archive_run_id=stage.run_id,
                    output_dir=stage.output_dir,
                    created_at=stage.started_at,
                    config=RunConfig(
                        self_improve_llm="gpt-5.5",
                        diagnose_llm="gpt-5.5",
                        downstream_llm="nemotron-3-super",
                        task_subset="swe-verified-60",
                        alpha=0.6,
                        beta=1.0,
                        cool_down=False,
                        seed=stage.seed,
                        planned_evals=stage.planned_evals,
                        max_workers=stage.max_workers,
                    ),
                )
            )
        return RegistryDocument(
            schema_version=1,
            runs=runs,
            views=[
                SavedView(
                    id=INITIAL_VIEW_ID,
                    display_name="Initial Test With Nemotron",
                    filter=SavedViewFilter(group=INITIAL_GROUP),
                    aggregate=SavedViewAggregate(),
                )
            ],
        )
```

- [ ] **Step 5: Add initial registry file**

Create `webui_data/runs.json` with five records for the current NVIDIA rollout. Use group exactly:

```json
"group": "initial test with nemotron"
```

Use codenames:

```text
quick-spark, green-signal, blue-anvil, amber-echo, steady-orbit
```

- [ ] **Step 6: Run registry tests to verify GREEN**

Run:

```bash
PYTHONPATH=webui/backend python3 -m pytest webui/backend/tests/test_registry.py -q
```

Expected: `2 passed`.

- [ ] **Step 7: Commit registry store**

Run:

```bash
git add webui/backend/hgm_workbench/models.py webui/backend/hgm_workbench/registry.py webui/backend/tests/test_registry.py webui_data/runs.json
git commit -m "feat: add HGM run registry store"
```

### Task 2: Registry API And Aggregation

**Files:**
- Modify: `webui/backend/hgm_workbench/app.py`
- Create: `webui/backend/hgm_workbench/routers/runs.py`
- Modify: `webui/backend/hgm_workbench/routers/__init__.py`
- Modify: `webui/backend/tests/test_api.py`

- [ ] **Step 1: Write failing API tests**

Append to `webui/backend/tests/test_api.py`:

```python
def test_runs_api_returns_independent_registry_runs(client):
    response = client.get("/api/runs")

    assert response.status_code == 200
    runs = response.json()
    assert runs[0]["run"]["group"] == "initial test with nemotron"
    assert runs[0]["run"]["display_name"] == "Trend Run A"
    assert runs[0]["metrics"]["actual_evals"] == 2


def test_run_groups_api_aggregates_registry_runs(client):
    response = client.get("/api/run-groups")

    assert response.status_code == 200
    groups = response.json()
    assert groups[0]["group"] == "initial test with nemotron"
    assert groups[0]["run_count"] == 1
    assert groups[0]["actual_evals"] == 2


def test_saved_view_aggregate_returns_points(client):
    response = client.get("/api/views/view_initial_test_with_nemotron/aggregate")

    assert response.status_code == 200
    aggregate = response.json()
    assert aggregate["view_id"] == "view_initial_test_with_nemotron"
    assert aggregate["group"] == "initial test with nemotron"
    assert aggregate["points"][0]["samples"] == 1
```

- [ ] **Step 2: Run API tests to verify RED**

Run:

```bash
PYTHONPATH=webui/backend python3 -m pytest webui/backend/tests/test_api.py -q
```

Expected: fail with `404 Not Found` for `/api/runs`.

- [ ] **Step 3: Wire registry into FastAPI app state**

Modify `webui/backend/hgm_workbench/app.py`:

```python
from .registry import RegistryStore
from .routers import archive, failures, lineage, nodes, performance, runs, stages


def create_app(
    archive_dir: str | Path | None = None,
    output_root: str | Path | None = None,
    registry_path: str | Path | None = None,
) -> FastAPI:
    ...
    registry_file = Path(registry_path) if registry_path else Path.cwd() / "webui_data" / "runs.json"
    registry = RegistryStore(registry_file).load_or_seed(resolved_archive, index)
    app.state.registry = registry
    app.state.registry_path = registry_file
    ...
    app.include_router(runs.router)
```

- [ ] **Step 4: Implement run enrichment and aggregate router**

Create `webui/backend/hgm_workbench/routers/runs.py`:

```python
from __future__ import annotations

from collections import defaultdict
from statistics import mean, median

from fastapi import APIRouter, HTTPException, Request

from ..models import AggregatePoint, AggregateSeries, RegistryRunSummary, RunGroupSummary, RunMetrics, SavedView

router = APIRouter(prefix="/api", tags=["runs"])


def _metrics_for_run(request: Request, archive_run_id: str) -> RunMetrics:
    index = request.app.state.index
    graph = index.lineage.get(archive_run_id)
    stage = next((stage for stage in index.stages if stage.run_id == archive_run_id), None)
    points = [point for point in index.performance if point.run_id == archive_run_id]
    failures = [failure for failure in index.failures if failure.stage_label == (stage.label if stage else None)]
    best_point = next((point for point in reversed(points) if point.best_mean_utility is not None), None)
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
        partial=bool(stage and stage.actual_evals and stage.planned_evals and stage.actual_evals < stage.planned_evals),
        warnings=stage.caveats if stage else [],
    )


def _run_summaries(request: Request) -> list[RegistryRunSummary]:
    return [
        RegistryRunSummary(run=run, metrics=_metrics_for_run(request, run.archive_run_id))
        for run in request.app.state.registry.runs
    ]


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
                display_name=group.title(),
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
```

- [ ] **Step 5: Run API tests to verify GREEN**

Run:

```bash
PYTHONPATH=webui/backend python3 -m pytest webui/backend/tests/test_api.py webui/backend/tests/test_registry.py -q
```

Expected: all tests pass.

- [ ] **Step 6: Commit registry API**

Run:

```bash
git add webui/backend/hgm_workbench/app.py webui/backend/hgm_workbench/routers/runs.py webui/backend/tests/test_api.py
git commit -m "feat: expose HGM run registry API"
```

### Task 3: Frontend Runs And Compare Views

**Files:**
- Modify: `webui/frontend/src/types.ts`
- Modify: `webui/frontend/src/api.ts`
- Modify: `webui/frontend/src/App.tsx`
- Modify: `webui/frontend/src/components/Layout.tsx`
- Create: `webui/frontend/src/pages/Runs.tsx`
- Create: `webui/frontend/src/pages/Compare.tsx`
- Modify: `webui/frontend/src/App.test.tsx`
- Modify: `webui/frontend/src/api.test.ts`
- Modify: `webui/frontend/src/styles.css`

- [ ] **Step 1: Add failing transform tests**

Append to `webui/frontend/src/api.test.ts`:

```typescript
import { aggregateDisplayName } from "./api";

it("formats registry group labels", () => {
  expect(aggregateDisplayName("initial test with nemotron")).toBe("Initial Test With Nemotron");
});
```

Expected behavior: title-case the group label for display while preserving raw group values in data.

- [ ] **Step 2: Add failing UI smoke assertions**

Extend mocked fetches in `webui/frontend/src/App.test.tsx` with:

```typescript
const runs = [
  {
    run: {
      id: "run_hgm_nvidia_20260430_trend_b",
      codename: "blue-anvil",
      display_name: "Trend Run B",
      group: "initial test with nemotron",
      job_type: "hgm_rollout",
      status: "completed",
      tags: ["hgm"],
      notes: "Independent run",
      archive_dir: "/archive",
      archive_run_id: "rollout_trend_b",
      output_dir: null,
      created_at: null,
      config: {
        self_improve_llm: "gpt-5.5",
        diagnose_llm: "gpt-5.5",
        downstream_llm: "nemotron-3-super",
        task_subset: "swe-verified-60",
        alpha: 0.6,
        beta: 1,
        cool_down: false,
        seed: 43,
        planned_evals: 250,
        max_workers: 12
      }
    },
    metrics: {
      actual_evals: 250,
      planned_evals: 250,
      estimated_billable_usd: 0,
      best_commit_id: "commit_best",
      best_mean_utility: 1,
      best_num_evals: 5,
      low_confidence: true,
      failure_count: 2,
      artifact_count: 10039,
      partial: false,
      warnings: []
    }
  }
];
const groups = [
  {
    group: "initial test with nemotron",
    display_name: "Initial Test With Nemotron",
    run_count: 1,
    actual_evals: 250,
    estimated_billable_usd: 0,
    best_score_max: 1,
    failure_count: 2
  }
];
const views = [
  {
    id: "view_initial_test_with_nemotron",
    display_name: "Initial Test With Nemotron",
    filter: { group: "initial test with nemotron", job_type: null, tags: [], run_ids: [] },
    aggregate: { x: "n_task_evals", y: "best_mean_utility", function: "mean", range: "minmax" }
  }
];
const aggregate = {
  view_id: "view_initial_test_with_nemotron",
  group: "initial test with nemotron",
  function: "mean",
  points: [{ x: 10, value: 0.5, samples: 1, minimum: 0.5, maximum: 0.5 }]
};
```

Add route responses:

```typescript
: path.endsWith("/api/runs")
  ? runs
  : path.endsWith("/api/run-groups")
    ? groups
    : path.endsWith("/api/views")
      ? views
      : path.includes("/api/views/")
        ? aggregate
```

Add assertions after rendering:

```typescript
expect(screen.getByText(/Runs/i)).toBeInTheDocument();
expect(screen.getByText(/Compare/i)).toBeInTheDocument();
```

- [ ] **Step 3: Run frontend tests to verify RED**

Run:

```bash
cd webui/frontend && npm test -- --run src/api.test.ts src/App.test.tsx
```

Expected: fail because `aggregateDisplayName`, Runs page, and Compare nav do not exist.

- [ ] **Step 4: Add frontend types and API helpers**

In `webui/frontend/src/types.ts`, add interfaces matching backend models:

```typescript
export interface RunConfig {
  self_improve_llm: string;
  diagnose_llm: string;
  downstream_llm: string;
  task_subset: string;
  alpha: number;
  beta: number;
  cool_down: boolean;
  seed: number | null;
  planned_evals: number | null;
  max_workers: number | null;
}

export interface RegistryRun {
  id: string;
  codename: string;
  display_name: string;
  group: string | null;
  job_type: string | null;
  status: string;
  tags: string[];
  notes: string;
  archive_dir: string;
  archive_run_id: string;
  output_dir: string | null;
  created_at: string | null;
  config: RunConfig;
}

export interface RunMetrics {
  actual_evals: number;
  planned_evals: number | null;
  estimated_billable_usd: number;
  best_commit_id: string | null;
  best_mean_utility: number | null;
  best_num_evals: number | null;
  low_confidence: boolean;
  failure_count: number;
  artifact_count: number;
  partial: boolean;
  warnings: string[];
}

export interface RegistryRunSummary {
  run: RegistryRun;
  metrics: RunMetrics;
}

export interface RunGroupSummary {
  group: string;
  display_name: string;
  run_count: number;
  actual_evals: number;
  estimated_billable_usd: number;
  best_score_max: number | null;
  failure_count: number;
}

export interface SavedView {
  id: string;
  display_name: string;
  filter: { group: string | null; job_type: string | null; tags: string[]; run_ids: string[] };
  aggregate: { x: string; y: string; function: string; range: string };
}

export interface AggregateSeries {
  view_id: string;
  group: string | null;
  function: string;
  points: Array<{ x: number; value: number | null; samples: number; minimum: number | null; maximum: number | null }>;
}
```

In `webui/frontend/src/api.ts`, add:

```typescript
  runs: () => getJson<RegistryRunSummary[]>("/api/runs"),
  runGroups: () => getJson<RunGroupSummary[]>("/api/run-groups"),
  views: () => getJson<SavedView[]>("/api/views"),
  aggregateView: (viewId: string) => getJson<AggregateSeries>(`/api/views/${encodeURIComponent(viewId)}/aggregate`)
```

Add helper:

```typescript
export function aggregateDisplayName(group: string | null | undefined): string {
  if (!group) return "Ungrouped";
  return group.replace(/\b\w/g, (char) => char.toUpperCase());
}
```

- [ ] **Step 5: Add Runs and Compare pages**

Create `webui/frontend/src/pages/Runs.tsx`:

```tsx
import type { RegistryRunSummary, RunGroupSummary } from "../types";

export function RunsPage({
  runs,
  groups,
  onOpenRun
}: {
  runs: RegistryRunSummary[];
  groups: RunGroupSummary[];
  onOpenRun: (archiveRunId: string) => void;
}) {
  return (
    <div className="page-stack">
      <section className="panel">
        <div className="panel-heading">
          <h2>Runs</h2>
          <span>Independent HGM executions; groups are metadata for comparison</span>
        </div>
        <div className="run-group-strip">
          {groups.map((group) => (
            <span key={group.group}>
              {group.display_name}: {group.run_count} runs, {group.actual_evals} evals
            </span>
          ))}
        </div>
        <div className="runs-table">
          {runs.map(({ run, metrics }) => (
            <button key={run.id} type="button" className="run-row" onClick={() => onOpenRun(run.archive_run_id)}>
              <strong>{run.codename}</strong>
              <span>{run.display_name}</span>
              <span>{run.group ?? "ungrouped"}</span>
              <span>{run.config.seed ?? "n/a"} seed</span>
              <span>{metrics.actual_evals}/{metrics.planned_evals ?? run.config.planned_evals ?? 0} evals</span>
              <span>{metrics.best_mean_utility?.toFixed(3) ?? "n/a"} best</span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
```

Create `webui/frontend/src/pages/Compare.tsx`:

```tsx
import ReactECharts from "echarts-for-react";

import type { AggregateSeries, RegistryRunSummary, SavedView } from "../types";

export function ComparePage({
  runs,
  views,
  aggregate
}: {
  runs: RegistryRunSummary[];
  views: SavedView[];
  aggregate?: AggregateSeries;
}) {
  const option = {
    animation: false,
    grid: { left: 48, right: 18, top: 32, bottom: 42 },
    tooltip: { trigger: "axis" },
    xAxis: { name: "run evals", type: "value" },
    yAxis: { name: "best score", type: "value", min: 0, max: 1 },
    series: [
      {
        name: aggregate?.group ?? "aggregate",
        type: "line",
        data: aggregate?.points.map((point) => [point.x, point.value]) ?? [],
        symbolSize: 7
      }
    ]
  };
  const keys = ["seed", "planned_evals", "max_workers"] as const;
  return (
    <div className="page-stack">
      <section className="panel chart-panel">
        <div className="panel-heading">
          <h2>Compare Runs</h2>
          <span>{views[0]?.display_name ?? "Saved view"} aggregate</span>
        </div>
        <ReactECharts option={option} style={{ height: 360, width: "100%" }} />
      </section>
      <section className="panel">
        <div className="panel-heading">
          <h2>Config Differences</h2>
          <span>Identical shared model settings are intentionally omitted</span>
        </div>
        <div className="config-grid">
          {runs.map(({ run }) => (
            <article className="config-card" key={run.id}>
              <strong>{run.codename}</strong>
              {keys.map((key) => (
                <div key={key}>
                  <span>{key}</span>
                  <b>{run.config[key] ?? "n/a"}</b>
                </div>
              ))}
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
```

- [ ] **Step 6: Wire navigation and queries**

In `Layout.tsx`, add `runs` and `compare` to `PageKey`, nav, and icons:

```typescript
import { Archive, ChartLine, GitCompare, GitFork, Home, ListTree, Rows3, TriangleAlert } from "lucide-react";

export type PageKey = "runs" | "overview" | "compare" | "performance" | "lineage" | "nodes" | "failures" | "archive";

const nav = [
  { key: "runs" as const, label: "Runs", icon: Rows3 },
  { key: "overview" as const, label: "Overview", icon: Home },
  { key: "compare" as const, label: "Compare", icon: GitCompare },
  ...
];
```

In `App.tsx`, add queries:

```typescript
const runs = useQuery({ queryKey: ["runs"], queryFn: api.runs });
const runGroups = useQuery({ queryKey: ["runGroups"], queryFn: api.runGroups });
const views = useQuery({ queryKey: ["views"], queryFn: api.views });
const defaultViewId = views.data?.[0]?.id ?? "";
const aggregate = useQuery({
  queryKey: ["aggregate", defaultViewId],
  queryFn: () => api.aggregateView(defaultViewId),
  enabled: Boolean(defaultViewId)
});
```

Render:

```tsx
{page === "runs" && (
  <RunsPage runs={runs.data ?? []} groups={runGroups.data ?? []} onOpenRun={() => setPage("overview")} />
)}
{page === "compare" && (
  <ComparePage runs={runs.data ?? []} views={views.data ?? []} aggregate={aggregate.data} />
)}
```

- [ ] **Step 7: Add CSS**

Add to `webui/frontend/src/styles.css`:

```css
.run-group-strip,
.runs-table,
.config-grid {
  display: grid;
  gap: 10px;
}

.run-row {
  align-items: center;
  background: #fff;
  border: 1px solid #dbe3ef;
  border-radius: 8px;
  color: inherit;
  display: grid;
  gap: 10px;
  grid-template-columns: 1.1fr 1.2fr 1.4fr 0.7fr 0.8fr 0.7fr;
  padding: 12px;
  text-align: left;
}

.config-grid {
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
}

.config-card {
  border: 1px solid #dbe3ef;
  border-radius: 8px;
  padding: 12px;
}

.config-card div {
  display: flex;
  justify-content: space-between;
  margin-top: 8px;
}

@media (max-width: 760px) {
  .run-row {
    grid-template-columns: 1fr;
  }
}
```

- [ ] **Step 8: Run frontend tests to verify GREEN**

Run:

```bash
cd webui/frontend && npm test -- --run src/api.test.ts src/App.test.tsx
```

Expected: all selected frontend tests pass.

- [ ] **Step 9: Commit frontend registry views**

Run:

```bash
git add webui/frontend/src
git commit -m "feat: add run registry views"
```

### Task 4: Clarify Budget Ladder Language

**Files:**
- Modify: `webui/frontend/src/components/StageGlossary.tsx`
- Modify: `webui/frontend/src/pages/Overview.tsx`
- Modify: `webui/frontend/src/pages/Performance.tsx`
- Modify: `webui/frontend/src/App.test.tsx`

- [ ] **Step 1: Write failing UI text test**

In `webui/frontend/src/App.test.tsx`, assert:

```typescript
expect(screen.getByText(/Budget Ladder Runs/i)).toBeInTheDocument();
expect(screen.getByText(/independent HGM executions/i)).toBeInTheDocument();
```

- [ ] **Step 2: Run UI test to verify RED**

Run:

```bash
cd webui/frontend && npm test -- --run src/App.test.tsx
```

Expected: fail because the UI still says `Run Ladder`.

- [ ] **Step 3: Update StageGlossary copy**

In `webui/frontend/src/components/StageGlossary.tsx`, change heading/copy:

```tsx
<h2>Budget Ladder Runs</h2>
<span>Smoke and trend runs are independent HGM executions sharing the same setup</span>
...
<p className="muted">
  These are not HGM algorithm stages. They are separate runs used to manage budget, observe signal, and compare variance.
</p>
```

- [ ] **Step 4: Update Overview and Performance interpretation copy**

In `Overview.tsx`, change `Task evals` detail from:

```tsx
detail="completed across stages"
```

to:

```tsx
detail="completed across independent runs"
```

In `Performance.tsx`, change interpretation:

```tsx
This chart compares independent HGM executions from the initial test with nemotron group. It does not treat smoke or trend labels as algorithm stages.
```

- [ ] **Step 5: Run UI test to verify GREEN**

Run:

```bash
cd webui/frontend && npm test -- --run src/App.test.tsx
```

Expected: pass.

- [ ] **Step 6: Commit copy update**

Run:

```bash
git add webui/frontend/src/components/StageGlossary.tsx webui/frontend/src/pages/Overview.tsx webui/frontend/src/pages/Performance.tsx webui/frontend/src/App.test.tsx
git commit -m "fix: clarify HGM budget ladder semantics"
```

### Task 5: Repo Instructions For The Logging System

**Files:**
- Create: `webui/RUN_LOGGING.md`
- Modify: `webui/README.md`
- Modify: `TROUBLESHOOTING.md`

- [ ] **Step 1: Create run logging documentation**

Create `webui/RUN_LOGGING.md`:

```markdown
# HGM Run Logging

The workbench uses a local JSON registry at `webui_data/runs.json`.

The registry is editable metadata. It does not replace the rollout archive. The
archive remains the immutable evidence source for logs, patches, lineage,
performance, token costs, and manifest checksums.

## Concepts

- Run: one independent HGM execution.
- Group: optional metadata used for filtering and aggregation.
- Config: normalized independent variables for comparison and reproduction.
- View: saved filter and aggregation settings over runs.

The initial group is `initial test with nemotron`.

## Add A Run

Add a new object to `runs`:

```json
{
  "id": "run_hgm_nvidia_YYYYMMDD_short_name",
  "codename": "fun-name",
  "display_name": "Human readable name",
  "group": "initial test with nemotron",
  "job_type": "hgm_rollout",
  "status": "completed",
  "tags": ["hgm", "nvidia"],
  "notes": "Why this run exists.",
  "archive_dir": "/absolute/path/to/archive",
  "archive_run_id": "archive_internal_run_id",
  "output_dir": "/absolute/path/to/output_hgm/run_dir",
  "created_at": "2026-05-02T00:00:00Z",
  "config": {
    "self_improve_llm": "gpt-5.5",
    "diagnose_llm": "gpt-5.5",
    "downstream_llm": "nemotron-3-super",
    "task_subset": "swe-verified-60",
    "alpha": 0.6,
    "beta": 1.0,
    "cool_down": false,
    "seed": 45,
    "planned_evals": 250,
    "max_workers": 12
  }
}
```

## Add A Comparison View

Add a new object to `views`:

```json
{
  "id": "view_initial_test_with_nemotron",
  "display_name": "Initial Test With Nemotron",
  "filter": {
    "group": "initial test with nemotron"
  },
  "aggregate": {
    "x": "n_task_evals",
    "y": "best_mean_utility",
    "function": "mean",
    "range": "minmax"
  }
}
```

Supported aggregate functions are `mean`, `min`, `max`, `median`, `sum`, and
`samples`.

## Verify

```bash
PYTHONPATH=webui/backend python3 -m pytest webui/backend/tests -q
cd webui/frontend
npm test -- --run
npm run build
```
```

- [ ] **Step 2: Link docs from README**

In `webui/README.md`, add:

```markdown
## Run Logging

Run metadata lives in `webui_data/runs.json`. See `webui/RUN_LOGGING.md` for
how to add HGM runs, groups, config snapshots, and saved comparison views.
```

- [ ] **Step 3: Log workbench issue record**

Append to `TROUBLESHOOTING.md`:

```markdown
## 2026-05-02 - Smoke/Trend Labels Were Misleading As Stages

- Component: workbench run model
- Symptom: the UI implied `smoke`, `trend_a`, `trend_b`, `trend_c`, and
  `trend_d` were stages of one HGM process.
- Root cause: the archive was initially indexed as one rollout with stage-like
  labels, but these labels describe independent HGM executions under the same
  budget-ladder setup.
- Fix: add a run registry where each execution is a separate run in group
  `initial test with nemotron`, and clarify copy in the UI.
```

- [ ] **Step 4: Commit docs**

Run:

```bash
git add webui/RUN_LOGGING.md webui/README.md TROUBLESHOOTING.md
git commit -m "docs: document HGM run logging"
```

### Task 6: Final Verification And Hosted Smoke

**Files:**
- No planned source edits unless verification identifies failures.

- [ ] **Step 1: Run backend tests**

Run:

```bash
PYTHONPATH=webui/backend python3 -m pytest webui/backend/tests -q
```

Expected: all backend tests pass.

- [ ] **Step 2: Run frontend tests and build**

Run:

```bash
cd webui/frontend
npm test -- --run
npm run build
```

Expected: tests pass and production build succeeds.

- [ ] **Step 3: Restart local workbench service**

Run:

```bash
systemctl --user restart hgm-workbench-49825.service
```

If restart fails because the transient unit cannot be restarted, run:

```bash
systemctl --user stop hgm-workbench-49825.service || true
systemd-run --user --unit=hgm-workbench-49825 \
  --working-directory=/home/ubuntu/git-repos/HGM/.worktrees/hgm-webui \
  --setenv=PYTHONPATH=/home/ubuntu/git-repos/HGM/.worktrees/hgm-webui/webui/backend \
  /usr/bin/python3 webui/run_workbench.py \
  --host 0.0.0.0 \
  --port 49825 \
  --archive-dir /home/ubuntu/git-repos/HGM/archives/hgm_nvidia_rollout_20260430T221349Z
```

- [ ] **Step 4: Verify live registry endpoints**

Run:

```bash
curl -sSf http://127.0.0.1:49825/api/runs | python3 -m json.tool | sed -n '1,80p'
curl -sSf http://127.0.0.1:49825/api/run-groups | python3 -m json.tool
curl -sSf http://127.0.0.1:49825/api/views/view_initial_test_with_nemotron/aggregate | python3 -m json.tool | sed -n '1,80p'
```

Expected:

- `/api/runs` includes `blue-anvil` and `initial test with nemotron`.
- `/api/run-groups` reports group `initial test with nemotron`.
- Aggregate endpoint returns points with `samples`.

- [ ] **Step 5: Browser screenshot smoke**

Run:

```bash
cd webui/frontend
npx --yes playwright screenshot \
  --browser=chromium \
  --viewport-size=1440,1000 \
  --wait-for-selector=.run-row \
  --timeout=30000 \
  http://127.0.0.1:49825 \
  /tmp/hgm-workbench-runs.png
```

Expected: screenshot shows Runs page with the `initial test with nemotron` group and fun codenames.

- [ ] **Step 6: Final commit if verification fixes were needed**

If verification required fixes, commit them:

```bash
git add webui webui_data TROUBLESHOOTING.md docs/superpowers
git commit -m "fix: stabilize HGM run registry"
```
