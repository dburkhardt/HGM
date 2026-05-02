# HGM Rollout Evidence Workbench

Local read-only UI for inspecting a completed HGM rollout archive. The backend indexes the archive into typed API responses; the frontend renders the operator overview, run ladder, Figure 1 Panel 2 analog chart, lineage, nodes, failure queue, and archive file inventory.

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
- `GET /api/lineage` and `GET /api/lineage/{run_id}` for run lineage.
- `GET /api/nodes/{run_id}/{commit_id}` for node evidence and patch summary.
- `GET /api/failures` for parsed failure events.
- `GET /api/archive/files` and `GET /api/archive/file?path=...` for archive inventory and text previews.

## Verify

```bash
PYTHONPATH=webui/backend python3 -m pytest webui/backend/tests -q
cd webui/frontend
npm test -- --run
npm run build
```
