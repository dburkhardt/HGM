# HGM Run Registry Design

## Purpose

Extend the HGM Rollout Evidence Workbench from a single-archive inspector into a
small local experiment tracker for HGM metalearning runs.

The durable unit is an independent HGM run. The previous `smoke`, `trend_a`,
`trend_b`, `trend_c`, and `trend_d` labels should no longer be modeled as
stages of one HGM process. They are separate HGM executions that share much of
the same rollout setup. The app should make that distinction obvious.

This design intentionally stays HGM-focused. It does not introduce a generic
HyperAgents ontology yet.

## Product Model

Follow the W&B-inspired shape discussed in the design session:

- **Project**: implicit local workspace for this repo and archive set. This can
  become a shared service namespace later.
- **Run**: atomic unit of computation. Each HGM execution gets one immutable run
  record.
- **Group**: optional string metadata on runs. A group is useful for filtering,
  coloring, and aggregation, but it is not required as a separate top-level
  entity.
- **Job type**: optional string metadata that describes the function of a run.
  For this workbench, use `hgm_rollout`.
- **Config**: per-run normalized independent variables used for comparison and
  reproduction.
- **Metrics**: derived run summaries such as eval counts, spend, best score,
  confidence, failure counts, and artifact counts.
- **Artifacts**: archive and local-output evidence attached to the run.
- **Saved view**: named filter plus aggregation settings over runs.

This keeps the model simple now and makes future sync easier: a shared service
can store runs, groups, configs, metrics, artifacts, and saved views without
needing to migrate from a forced experiment-group hierarchy.

## Naming

Every run has three name-like fields:

- `id`: immutable, boring, globally unique inside the registry. Example:
  `run_hgm_nvidia_20260430_trend_b`.
- `codename`: fun, human-facing, stable unless explicitly edited. Example:
  `blue-anvil`.
- `display_name`: editable descriptive label. Example: `Trend Run B`.

The UI should show the codename and display name together. Internal links,
joins, and saved views should use `id`.

Groups can also have human-friendly strings:

- Example group: `nvidia-budget-ladder-20260430`
- Display label derived in UI: `NVIDIA Budget Ladder`

Groups are metadata, not required entities.

## Local Registry

Store editable local metadata in:

```text
webui_data/runs.json
```

Initial schema:

```json
{
  "schema_version": 1,
  "runs": [
    {
      "id": "run_hgm_nvidia_20260430_trend_b",
      "codename": "blue-anvil",
      "display_name": "Trend Run B",
      "group": "nvidia-budget-ladder-20260430",
      "job_type": "hgm_rollout",
      "status": "completed",
      "tags": ["hgm", "nvidia", "swe-verified-60", "trend"],
      "notes": "Independent 250-eval run; archived selected-node source.",
      "archive_dir": "/home/ubuntu/git-repos/HGM/archives/hgm_nvidia_rollout_20260430T221349Z",
      "archive_run_id": "hgm_nvidia_rollout_20260430T221349Z_trend_b",
      "output_dir": "/home/ubuntu/git-repos/HGM/output_hgm/hgm_nvidia_rollout_20260430T221349Z_trend_b",
      "created_at": "2026-05-01T06:10:00Z",
      "config": {
        "self_improve_llm": "gpt-5.5",
        "diagnose_llm": "gpt-5.5",
        "downstream_llm": "nemotron-3-super",
        "task_subset": "swe-verified-60",
        "alpha": 0.6,
        "beta": 1.0,
        "cool_down": false,
        "seed": 43,
        "planned_evals": 250,
        "max_workers": 12
      }
    }
  ],
  "views": [
    {
      "id": "view_nvidia_budget_ladder",
      "display_name": "NVIDIA Budget Ladder",
      "filter": {
        "group": "nvidia-budget-ladder-20260430"
      },
      "aggregate": {
        "x": "n_task_evals",
        "y": "best_mean_utility",
        "function": "mean",
        "range": "minmax"
      }
    }
  ]
}
```

The registry is editable local metadata. The archive remains the immutable
evidence source.

## Initial Run Records

Seed the first registry from the current archive:

- `run_hgm_nvidia_20260430_smoke`
  - Display: `Smoke Check`
  - Purpose: end-to-end validation before material spend.
  - Planned evals: 20
  - Seed: 42
  - Workers: 8
- `run_hgm_nvidia_20260430_trend_a`
  - Display: `Trend Run A`
  - Purpose: first independent trend run to look for improvement signal.
  - Planned/actual evals: 150
  - Seed: 42
  - Workers: 12
- `run_hgm_nvidia_20260430_trend_b`
  - Display: `Trend Run B`
  - Purpose: independent 250-eval run and archived selected-node source.
  - Planned/actual evals: 250
  - Seed: 43
  - Workers: 12
- `run_hgm_nvidia_20260430_trend_c`
  - Display: `Trend Run C`
  - Purpose: independent repeat for variance, partial due to JSON metadata
    issue.
  - Planned evals: 250
  - Actual evals: 33
  - Seed: 44
  - Workers: 12
- `run_hgm_nvidia_20260430_trend_d`
  - Display: `Trend Run D`
  - Purpose: independent repeat to recover comparison signal after partial
    trend C.
  - Planned/actual evals: 250
  - Seed: 45
  - Workers: 12

All five should share:

```json
{
  "group": "nvidia-budget-ladder-20260430",
  "job_type": "hgm_rollout",
  "self_improve_llm": "gpt-5.5",
  "diagnose_llm": "gpt-5.5",
  "downstream_llm": "nemotron-3-super",
  "task_subset": "swe-verified-60",
  "alpha": 0.6,
  "beta": 1.0,
  "cool_down": false
}
```

## Backend Changes

Add registry-aware APIs while preserving existing single-archive endpoints:

- `GET /api/runs`
  - Returns registry runs enriched with derived metrics from the archive.
- `GET /api/runs/{run_id}`
  - Returns one registry run plus derived summary, lineage, failures, and
    artifact availability.
- `GET /api/run-groups`
  - Returns discovered group strings with aggregate summaries.
- `GET /api/views`
  - Returns saved views from the registry.
- `GET /api/views/{view_id}/aggregate`
  - Applies the saved view filter and aggregation settings to runs.

Existing endpoints should accept an optional run identity where practical:

- `/api/lineage/{archive_run_id}` remains valid.
- `/api/nodes/{archive_run_id}/{commit_id}` remains valid.
- Archive-wide endpoints remain valid for raw evidence browsing.

Implementation detail:

- Add a `RegistryStore` that loads `webui_data/runs.json`.
- Add Pydantic models for `RegistryRun`, `RunConfig`, `SavedView`,
  `RunSummary`, `RunGroupSummary`, and `AggregateSeries`.
- Add a registry seeding helper that can create the initial five records if the
  registry file does not exist.
- Keep writes conservative. For this first version, creating/seeding the local
  registry file is acceptable; editing through the UI can wait unless explicitly
  requested.

## Frontend Changes

Add a top-level run table before the archive detail view:

- New page: `Runs`
  - Table of independent HGM runs.
  - Columns: codename, display name, group, status, seed, planned evals, actual
    evals, spend, best score, best eval count, failure count, selected node,
    archive run ID.
  - Group/filter controls for `group`, `job_type`, tags, status, and seed.
  - Clear copy: “These are independent HGM executions. Groups are only metadata
    used for comparison.”

- New page or panel: `Compare`
  - Select or filter runs.
  - Aggregate performance by group or selected runs.
  - Supported aggregation functions: `mean`, `min`, `max`, `median`, `sum`,
    `samples`.
  - Initial chart: best score over HGM evals, one line per run, optional group
    aggregate overlay.
  - Config comparer: show run config columns and hide identical keys.

- Existing Overview changes:
  - Rename `Run Ladder` to `Budget Ladder Runs`.
  - Explain that smoke/trend A/B/C/D are independent runs, not algorithm stages.
  - When opened from a selected registry run, make Overview run-scoped by
    default.

## Aggregation Semantics

Aggregation should operate over independent runs, never over HGM nodes unless
the UI explicitly says node-level aggregation.

For chart aggregation:

- Align x-axis by each run's local `n_task_evals`.
- For each x bucket, collect visible runs with points in that bucket.
- Compute selected aggregate function over `best_mean_utility`.
- Show sample count per bucket.
- Optional range shading:
  - `minmax`
  - `stddev`
  - none

For summary aggregation:

- `samples`: number of runs.
- `mean_spend`: average billable spend for selected runs.
- `total_spend`: sum billable spend for selected runs.
- `best_score_max`: maximum selected/best score among runs.
- `robust_score_max`: maximum score among candidates with at least 10 evals.
- `failure_count_sum`: total parsed failure events.

The UI should distinguish “selected best” from “robust best” because the
archived selected node can be low-confidence.

## Error Handling

- If `webui_data/runs.json` is missing, seed it from the known NVIDIA archive
  and show a non-blocking notice.
- If a registry run points at a missing archive directory, keep the run visible
  and mark evidence as unavailable.
- If a registry run references an `archive_run_id` not found in the archive,
  show a run-level warning and omit lineage/performance details for that run.
- If the registry schema version is unsupported, fail read-only with a clear
  message and do not modify the file.
- If aggregation has fewer than two runs, show the individual line and a note
  that group aggregation needs multiple runs.

## Testing

Backend:

- Registry loader parses `webui_data/runs.json`.
- Missing registry can be seeded from the current archive.
- `/api/runs` returns five independent runs for the current archive.
- `trend_c` is marked partial at run level.
- Group summary for `nvidia-budget-ladder-20260430` reports five runs and 703
  actual evals.
- Aggregate endpoint returns sample counts and mean/min/max series for selected
  runs.

Frontend:

- Runs page renders fun codenames and display names.
- Runs page explains that groups are metadata.
- Budget ladder panel no longer implies smoke/trend A/B/C/D are stages of one
  HGM process.
- Compare page can render at least two runs and an aggregate series.
- Config comparer hides identical keys and shows seed/eval-budget differences.

## Non-Goals

- No shared database implementation in this iteration.
- No HyperAgents-general ontology in this iteration.
- No full UI editing workflow for all registry fields unless explicitly
  requested.
- No mutation of archived evidence files.
