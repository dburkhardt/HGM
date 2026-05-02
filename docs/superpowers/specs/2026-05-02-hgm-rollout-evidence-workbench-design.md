# HGM Rollout Evidence Workbench Design

## Purpose

Build a local, operator-focused web UI for inspecting the completed NVIDIA HGM
rollout archive. The UI should help a human understand what happened, which
node was selected, how performance changed over time, how lineage relates to
metalearning, and where failure modes affected the run.

This is not a public marketing dashboard and not an exact reproduction of the
HGM paper's Figure 1. It is a local archive workbench hosted on this machine and
accessed through SSH port forwarding.

## User And Workflow

Primary user: the rollout operator.

Primary workflow:

1. Open the Overview and verify archive health, spend, stage completion, and
   caveats.
2. Inspect the Figure 1 panel 2 analog on Performance.
3. Inspect the HGM search tree on Lineage to see which branches improved.
4. Open a node detail drawer to inspect selected node metadata, confidence,
   patch summary, raw diff, and logs.
5. Review Failures to understand timeouts, JSON decode problems, empty patches,
   low-confidence best nodes, and archive/watchdog issues.
6. Use Archive as the raw evidence browser for reports, stage logs, manifest
   entries, and troubleshooting documents.

## Product Shape

Use the approved Evidence Workbench structure with lineage visible on the first
screen.

Top-level navigation:

- Overview
- Performance
- Lineage
- Nodes
- Failures
- Archive

The Overview layout is lineage-forward:

- Top row: archive verification, spend, total task evals, selected best node.
- Main row: Figure 1 panel 2 analog beside a compact HGM lineage preview.
- Supporting row: caveats, selected candidate details, and failure queue.
- Visible Run Ladder / Stage Glossary explaining smoke and trend stages.

Stage definitions must be visible without requiring raw JSON inspection:

- `smoke`: 20 evals, seed 42, 8 workers; end-to-end shakedown.
- `trend_a`: 150 evals, seed 42, 12 workers; first real trend run.
- `trend_b`: 250 evals, seed 43, 12 workers; full variance/trend run and source
  of the archived best node.
- `trend_c`: planned 250 evals, seed 44, 12 workers; partial run with 33 actual
  evals due to a JSON metadata issue.
- `trend_d`: 250 evals, seed 45, 12 workers; second full variance/trend run.

## Data Sources

Primary archive:

- `archives/hgm_nvidia_rollout_20260430T221349Z/`

Important files:

- `README.md`
- `manifest.json`
- `reports/performance_over_time.csv`
- `reports/token_cost_ledger.csv`
- `reports/best_node.json`
- `runs/*/hgm_metadata.jsonl`
- `runs/*/hgm_outer.log`
- `control/stage_*.json`
- `control/stage_*.log`
- `control/TROUBLESHOOTING.md`
- `control/watchdog_events.jsonl`
- `control/HEADLESS_MONITOR_DESIGN.md`

When available, the app may also read the local `output_hgm/` run directories to
surface node artifacts that were not deeply copied into the archive view, such as
`model_patch.diff`, `self_evo.md`, `self_improve.log`, and node `metadata.json`.
The app must clearly mark whether an artifact came from the verified archive or
from local output directories.

## Architecture

Use a small local full-stack app under a dedicated `webui/` directory:

- `webui/backend/`: FastAPI app and archive indexer.
- `webui/frontend/`: Vite React TypeScript app.

Backend:

- FastAPI with modular `APIRouter` routers for archive, stages, performance,
  lineage, nodes, failures, and files.
- Pydantic response models for all endpoints.
- Read-only archive indexer service that parses files into normalized in-memory
  data.
- Manual refresh endpoint for reparsing local files.
- No writes to archive files from the UI.

Frontend:

- Vite + React + TypeScript.
- Tailwind + shadcn/ui for UI primitives.
- TanStack Router for routes.
- TanStack Query for server-state fetching and caching.
- Apache ECharts for performance and Figure 1 panel 2 analog charts.
- React Flow for lineage graph visualization.
- Monaco diff editor or a lighter diff viewer for raw patch inspection.

Hosting:

- Development: run FastAPI and Vite with a Vite proxy for `/api/*`.
- Local hosted mode: build the Vite frontend and serve static assets from
  FastAPI so the UI is available on a single port for SSH forwarding.
- Default bind should be localhost for safety; allow explicit host/port flags
  when the operator needs remote forwarding.

## Backend API

Use typed response models and stable, read-only endpoints:

- `GET /api/archive/summary`
  - Archive path, tarball path, verification status, artifact count, final spend,
    run count, generated time, and data-source warnings.
- `GET /api/stages`
  - Stage glossary plus planned evals, actual evals, seed, workers, start time,
    return code, stage command, and caveats.
- `GET /api/performance`
  - Parsed performance-over-time records with stage annotations and confidence
    fields.
- `GET /api/lineage`
  - List of available runs/stages.
- `GET /api/lineage/{run_id}`
  - Nodes and edges derived from `hgm_metadata.jsonl`, including parent
    relationships, commit IDs, scores, eval counts, and confidence flags.
- `GET /api/nodes/{run_id}/{commit_id}`
  - Node metadata, score evidence, parent/children, artifact availability, and
    links to related logs.
- `GET /api/nodes/{run_id}/{commit_id}/diff`
  - Raw diff and parsed file summary when a patch is available.
- `GET /api/failures`
  - Failure events parsed from stage logs, watchdog logs, and
    `TROUBLESHOOTING.md`, grouped by type and stage.
- `GET /api/archive/files`
  - Manifest-backed file tree with sizes, SHA256, and safe read links.
- `GET /api/archive/file?path=...`
  - Read-only file content endpoint constrained to the archive root and selected
    local output roots.

## Confidence And Interpretation Rules

The UI must distinguish score from confidence:

- Mark nodes with fewer than 10 evals as low-confidence.
- Show the archived best node (`1.0` over `5` evals) as selected but
  low-confidence.
- Highlight robust candidates separately, such as candidates with larger eval
  counts even if their mean utility is lower.
- Mark `trend_c` as partial because actual evals were 33 of planned 250.
- Never imply this run reproduces the paper's main result. Label the chart as a
  Figure 1 panel 2 analog for this NVIDIA rollout.

## UI Pages

### Overview

Dense operator landing page:

- Archive verified state and artifact count.
- Final parsed spend.
- Total completed task evals.
- Selected best node and confidence warning.
- Figure 1 panel 2 analog preview.
- HGM lineage preview.
- Stage glossary / run ladder.
- Caveat queue.
- Links to best patch, performance CSV, cost ledger, stage logs, and
  troubleshooting notes.

### Performance

Interactive chart page:

- Best-found score over cumulative task evals.
- Toggle x-axis between task evals, stage, and estimated spend.
- Stage bands and hover tooltips.
- Markers for selected best node, robust candidate, partial stage, and
  low-confidence nodes.
- Export chart as PNG/SVG if practical.

### Lineage

Interactive HGM tree:

- Nodes colored by mean utility.
- Node size based on number of evals.
- Badges for selected best, robust candidate, low confidence, partial-stage
  node, and failure-associated node.
- Filters by stage, score range, eval count, confidence, and failure status.
- Click a node to open the node detail drawer.

### Nodes

Searchable node inspector:

- Run, commit ID, parent ID, children, score, eval count, checkpoint.
- Diff summary by changed file.
- Raw diff viewer.
- `self_evo.md`, `self_improve.log`, `metadata.json`, and related task outcomes
  when available.
- Source badge indicating verified archive vs local output directory.

### Failures

Failure analysis page:

- Group by failure type: timeouts, JSON decode errors, empty patches,
  low-confidence selections, archive/watchdog issues, and harness warnings.
- Group by stage and time.
- Link each issue to log excerpts and affected node/task when parseable.
- Include `TROUBLESHOOTING.md` entries as first-class evidence.

### Archive

Raw evidence browser:

- Manifest-backed file tree.
- Search by filename and path.
- File metadata: size, SHA256, archive path.
- Safe read-only file preview for text, JSON, CSV, logs, diffs, and markdown.
- Clear warnings for large files and binary files.

## Error Handling

- If the archive path is missing, show a setup error with the expected path and
  a CLI flag/env var for overriding it.
- If manifest verification is stale or fails, show the mismatch summary and do
  not hide parsed data.
- If a file cannot be parsed, show a partial-data warning with the source file
  and parser error.
- If local `output_hgm` artifacts are unavailable, keep the archive UI usable and
  mark node-level artifacts as missing.
- If a log is too large, stream or page excerpts instead of loading the full file
  into the browser.

## Testing

Backend tests:

- Parse pretty-printed JSON object streams in `hgm_metadata.jsonl`.
- Parse `performance_over_time.csv`.
- Parse `token_cost_ledger.csv`.
- Parse `stage_*.json` into stage definitions and actual/planned evals.
- Extract failure events from stage logs and `TROUBLESHOOTING.md`.
- Verify path traversal protection for file preview endpoints.
- API tests with FastAPI test client for all primary endpoints.

Frontend tests:

- Transform API records into chart series and stage bands.
- Render Overview with caveats and stage glossary.
- Render Performance chart with non-empty series.
- Render Lineage graph with nodes and edges.
- Render node detail drawer and diff summary empty states.

End-to-end smoke:

- Start the local server.
- Open Overview.
- Confirm status cards, stage glossary, chart, and lineage preview render.
- Navigate to Performance, Lineage, Nodes, Failures, and Archive.
- Open the selected best node and verify raw evidence links are present.

## Acceptance Criteria

- App runs locally and is reachable via a single forwarded port.
- Overview explains what `trend_a`, `trend_b`, `trend_c`, and `trend_d` mean.
- Figure 1 panel 2 analog is visible and clearly labeled as an NVIDIA rollout
  analog.
- Selected best node is visible with confidence warning and diff access.
- Robust candidate and low-confidence best are visually distinguishable.
- Failure modes are discoverable without manually grepping logs.
- Archive browser can inspect manifest-backed evidence.
- App does not mutate archive data.
- Backend and frontend tests cover parser, API, chart, lineage, and file safety
  behavior.

## Sources Consulted

- FastAPI larger application structure and `APIRouter`:
  https://fastapi.tiangolo.com/tutorial/bigger-applications/
- FastAPI response models:
  https://fastapi.tiangolo.com/tutorial/response-model/
- FastAPI static files:
  https://fastapi.tiangolo.com/tutorial/static-files/
- Pydantic models:
  https://docs.pydantic.dev/latest/concepts/models/
- TanStack Query server-state caching:
  https://tanstack.com/query/latest/docs/framework/react/overview
- Vite server options and proxy support:
  https://vite.dev/config/server-options.html
