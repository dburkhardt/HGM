# HGM Rollout Evidence Workbench

Local read-only UI for inspecting a completed HGM rollout archive. The backend indexes the archive into typed API responses; the frontend renders the run registry, saved comparisons, operator overview, budget ladder, Figure 1 Panel 2 analog chart, lineage, nodes, reconstructed node source files, failure queue, and archive file inventory.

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
- `GET /api/nodes/{run_id}/{commit_id}/source` for a reconstructed node source snapshot.
- `GET /api/nodes/{run_id}/{commit_id}/source/file?path=...` for individual node source files.
- `GET /api/failures` for parsed failure events.
- `GET /api/archive/files` and `GET /api/archive/file?path=...` for archive inventory and text previews.

## Source Snapshots And Git Mirrors

The workbench treats Git/GitHub as the right home for node source code, concise metadata, and patches. Bulky SWE harness logs, prediction dumps, tarballs, and generated caches should stay in the rollout archive or object storage.

Node source is reconstructed by copying each run's `initial/src` tree and applying node `model_patch.diff` files through the HGM parent chain. The local cache lives under `webui_data/source_snapshots/`.

Export a Git-friendly mirror with one directory per run and node:

```bash
python3 webui/export_git_mirror.py \
  --archive-dir /home/ubuntu/git-repos/HGM/archives/hgm_nvidia_rollout_20260430T221349Z \
  --output-root /home/ubuntu/git-repos/HGM/output_hgm \
  --mirror-dir webui_data/git_mirror \
  --clean \
  --init-git
```

The mirror layout is:

```text
runs/<run_id>/
  lineage.json
  run.json
  nodes/<node_id>_<commit_id>/
    node.json
    metadata.json
    self_evo.md
    self_improve.log
    model_patch.diff
    source_snapshot.json
    files/
      coding_agent.py
      ...
```

Push that mirror directory to GitHub when you want GitHub-native browsing and sharing.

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
