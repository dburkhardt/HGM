# HGM Rollout Evidence Workbench

Local read-only UI for inspecting a completed HGM rollout archive. The backend indexes the archive into typed API responses; the frontend renders the run registry, saved comparisons, operator overview, budget ladder, Figure 1 Panel 2 analog chart, lineage, nodes, failure queue, and archive file inventory.

## Setup

Install backend dependencies:

```bash
python3 -m pip install --user -r webui/backend/requirements.txt
```

Install frontend dependencies and build the static app:

```bash
cd webui/frontend
npm install
npm run build
```

## Run

Serve the built UI and API on one port:

```bash
python3 webui/run_workbench.py \
  --host 0.0.0.0 \
  --port 8787 \
  --archive-dir /home/ubuntu/git-repos/HGM/archives/hgm_nvidia_rollout_20260430T221349Z
```

The server exposes:

- `GET /` for the built web UI.
- `GET /api/archive/summary` for top-level archive status.
- `GET /api/stages` for the visible smoke/trend run ladder.
- `GET /api/performance` for performance-over-time points.
- `GET /api/runs` for named registry runs and archive-derived metrics.
- `GET /api/run-groups` for grouped run summaries.
- `GET /api/views` and `GET /api/views/{view_id}/aggregate` for saved comparison views.
- `GET /api/lineage` and `GET /api/lineage/{run_id}` for run lineage.
- `GET /api/nodes/{run_id}/{commit_id}` for node evidence and patch summary.
- `GET /api/failures` for parsed failure events.
- `GET /api/archive/files` and `GET /api/archive/file?path=...` for archive inventory and text previews.

## Run Logging

Named runs, groups, reproducibility config, and saved aggregate views live in `webui_data/runs.json`. The current group is `initial test with nemotron`, and each smoke/trend label is treated as an independent HGM execution.

See `webui/RUN_LOGGING.md` before adding or renaming runs.

## Verify

```bash
PYTHONPATH=webui/backend python3 -m pytest webui/backend/tests -q
cd webui/frontend
npm test -- --run
npm run build
```
