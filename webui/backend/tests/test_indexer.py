import csv
import json
from pathlib import Path

from hgm_workbench.indexer import ArchiveIndexer
from hgm_workbench.json_stream import parse_json_objects


def write_minimal_archive(tmp_path: Path) -> Path:
    archive = tmp_path / "archive"
    (archive / "reports").mkdir(parents=True)
    (archive / "control").mkdir()
    run_dir = archive / "runs" / "rollout_trend_a"
    run_dir.mkdir(parents=True)
    initial_src = run_dir / "initial" / "src"
    initial_src.mkdir(parents=True)

    artifacts = [
        {
            "path": "reports/performance_over_time.csv",
            "sha256": "abc",
            "size_bytes": 10,
        },
        {
            "path": "control/stage_trend_a.json",
            "sha256": "def",
            "size_bytes": 20,
        },
    ]
    (archive / "manifest.json").write_text(json.dumps({"artifacts": artifacts}))
    (initial_src / "coding_agent.py").write_text("def forward():\n    return 'base'\n")
    (initial_src / "README.md").write_text("# Initial agent\n")
    (archive / "README.md").write_text(
        "- Estimated billable spend in parsed logs: $12.50\n"
    )
    (archive / "reports" / "best_node.json").write_text(
        json.dumps(
            {
                "run_id": "rollout_trend_a",
                "best_commit_id": "commit_a",
                "best_mean_utility": 0.5,
                "best_num_evals": 2,
            }
        )
    )
    with (archive / "reports" / "performance_over_time.csv").open("w", newline="") as handle:
        writer = csv.DictWriter(
            handle,
            fieldnames=[
                "run_id",
                "checkpoint_index",
                "n_task_evals",
                "node_count",
                "total_node_evals",
                "best_commit_id",
                "best_parent_id",
                "best_mean_utility",
                "best_num_evals",
            ],
        )
        writer.writeheader()
        writer.writerow(
            {
                "run_id": "rollout_trend_a",
                "checkpoint_index": 0,
                "n_task_evals": 2,
                "node_count": 1,
                "total_node_evals": 2,
                "best_commit_id": "commit_a",
                "best_parent_id": 0,
                "best_mean_utility": 0.5,
                "best_num_evals": 2,
            }
        )
    with (archive / "reports" / "token_cost_ledger.csv").open("w", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=["estimated_billable_cost_usd"])
        writer.writeheader()
        writer.writerow({"estimated_billable_cost_usd": "12.5"})
    (archive / "control" / "stage_trend_a.json").write_text(
        json.dumps(
            {
                "stage_label": "trend_a",
                "seed": 42,
                "max_task_evals": 10,
                "max_workers": 4,
                "started_at": "2026-05-01T00:00:00+00:00",
                "returncode": 0,
                "command": ["python3", "hgm.py"],
            }
        )
    )
    (run_dir / "hgm_metadata.jsonl").write_text(
        '{\n  "n_task_evals": 1,\n  "nodes": [{"id": 1, "parent_id": 0, "commit_id": "commit_a", "mean_utility": 0.0, "num_evals": 1}]\n}\n'
        '{\n  "n_task_evals": 2,\n  "nodes": [{"id": 1, "parent_id": 0, "commit_id": "commit_a", "mean_utility": 0.5, "num_evals": 2}]\n}\n'
    )
    node_dir = run_dir / "commit_a"
    node_dir.mkdir()
    (node_dir / "metadata.json").write_text(json.dumps({"run_id": "commit_a", "parent_commit": "initial"}))
    (node_dir / "model_patch.diff").write_text(
        "diff --git a/coding_agent.py b/coding_agent.py\n"
        "index 1111111..2222222 100644\n"
        "--- a/coding_agent.py\n"
        "+++ b/coding_agent.py\n"
        "@@ -1,2 +1,2 @@\n"
        " def forward():\n"
        "-    return 'base'\n"
        "+    return 'patched'\n"
    )
    return archive


def test_parse_json_objects_handles_pretty_concatenated_objects():
    text = '{\n  "n_task_evals": 1,\n  "nodes": []\n}\n{\n  "n_task_evals": 2,\n  "nodes": []\n}\n'

    assert [obj["n_task_evals"] for obj in parse_json_objects(text)] == [1, 2]


def test_archive_indexer_builds_stage_summary(tmp_path):
    archive = write_minimal_archive(tmp_path)

    index = ArchiveIndexer(archive).build()

    assert index.summary.verified_artifacts == 2
    assert index.summary.estimated_billable_usd == 12.5
    assert index.summary.best_commit_id == "commit_a"
    assert index.stages[0].label == "trend_a"
    assert index.stages[0].actual_evals == 2
    assert index.stages[0].planned_evals == 10
    assert index.lineage["rollout_trend_a"].nodes[0].commit_id == "commit_a"
