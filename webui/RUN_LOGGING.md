# HGM Run Logging

The workbench has a small run registry at `webui_data/runs.json`. It is the local source of truth for naming runs, grouping independent executions, storing config metadata, and defining saved aggregate views. Archive-derived metrics still come from the rollout archive.

## Concepts

- `run`: one independent HGM execution. A smoke run, Trend A, Trend B, and later repeats are separate runs even when they share the same config family.
- `group`: a comparison set of related runs. The current group is `initial test with nemotron`.
- `codename`: short human-friendly run name for UI tables and discussion, such as `blue-anvil`.
- `job_type`: backend/framework family, currently `hgm_rollout`.
- `tags`: filter hints for future sync and UI search.
- `config`: reproducibility settings that should be known without rereading shell logs.
- `archive_run_id`: the run id inside the archive metadata. This links the registry entry to lineage, patches, failures, and performance points.
- `view`: a saved aggregation over one group or run subset. This is how comparison charts are defined.

## Storage Model

Use three storage layers:

- Git/GitHub: reconstructed node source files, `model_patch.diff`, `node.json`, lineage JSON, configs, and short summaries.
- Workbench registry/API: run names, groups, metric aggregation, lineage lookup, file search, and URL routing state.
- Archive/object storage: raw SWE harness logs, prediction dumps, compressed archives, generated caches, and other bulky outputs.

The `Files` tab on a run page reads reconstructed node source snapshots from the backend. To create a GitHub-browsable mirror, run:

```bash
python3 webui/export_git_mirror.py \
  --archive-dir /home/ubuntu/git-repos/HGM/archives/hgm_nvidia_rollout_20260430T221349Z \
  --output-root /home/ubuntu/git-repos/HGM/output_hgm \
  --mirror-dir webui_data/git_mirror \
  --clean \
  --init-git
```

For a quick smoke export, add:

```bash
--run-id hgm_nvidia_rollout_20260430T221349Z_trend_b --max-nodes 1
```

## Add A Run

Edit `webui_data/runs.json` and append a `runs[]` entry:

```json
{
  "id": "run_hgm_nvidia_YYYYMMDD_fun_name",
  "codename": "fun-name",
  "display_name": "Short operator label",
  "group": "initial test with nemotron",
  "job_type": "hgm_rollout",
  "status": "running",
  "tags": ["hgm", "nvidia", "swe-verified-60", "trend"],
  "notes": "Why this run exists and how it differs.",
  "archive_dir": "/home/ubuntu/git-repos/HGM/archives/hgm_nvidia_rollout_YYYYMMDDTHHMMSSZ",
  "archive_run_id": "hgm_nvidia_rollout_YYYYMMDDTHHMMSSZ_trend_x",
  "output_dir": "/home/ubuntu/git-repos/HGM/output_hgm/hgm_nvidia_rollout_YYYYMMDDTHHMMSSZ_trend_x",
  "created_at": "2026-05-02T00:00:00+00:00",
  "config": {
    "self_improve_llm": "gpt-5.5",
    "diagnose_llm": "gpt-5.5",
    "downstream_llm": "nemotron-3-super",
    "task_subset": "swe-verified-60",
    "alpha": 0.6,
    "beta": 1.0,
    "cool_down": false,
    "seed": 46,
    "planned_evals": 250,
    "max_workers": 12
  }
}
```

Use stable ids and fun codenames. Do not reuse `id` or `codename` across runs.

## Add A Saved View

Append a `views[]` entry when a comparison should be reusable:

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

The UI currently reads the first saved view for the Compare page.

## Verify Registry Data

Run the backend and frontend checks after editing registry data:

```bash
PYTHONPATH=webui/backend python3 -m pytest webui/backend/tests/test_registry.py webui/backend/tests/test_api.py -q
cd webui/frontend
npm test -- --run
npm run build
```

With the workbench server running, inspect registry endpoints:

```bash
curl -sSf http://127.0.0.1:49825/api/runs | python3 -m json.tool
curl -sSf http://127.0.0.1:49825/api/run-groups | python3 -m json.tool
curl -sSf http://127.0.0.1:49825/api/views/view_initial_test_with_nemotron/aggregate | python3 -m json.tool
```

## Troubleshooting Log

Operational issues should be appended to `TROUBLESHOOTING.md` with:

- date
- component
- symptom
- root cause
- fix
- verification command

Keep logs factual and include exact commands so another session can continue without reconstructing context from chat history.
