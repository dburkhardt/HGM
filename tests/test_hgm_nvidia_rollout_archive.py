import argparse
import importlib.util
import json
from pathlib import Path


SCRIPT_PATH = Path(__file__).resolve().parents[1] / "scripts" / "hgm_nvidia_rollout.py"
SPEC = importlib.util.spec_from_file_location("hgm_nvidia_rollout", SCRIPT_PATH)
hgm_nvidia_rollout = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(hgm_nvidia_rollout)


def test_archive_rollout_writes_manifest_reports_and_tarball(tmp_path):
    run_dir = tmp_path / "output_hgm" / "smoke_run"
    child_dir = run_dir / "child_b"
    child_dir.mkdir(parents=True)
    (child_dir / "metadata.json").write_text(
        json.dumps(
            {
                "overall_performance": {
                    "accuracy_score": 1.0,
                    "total_resolved_instances": 1,
                    "total_submitted_instances": 1,
                    "total_submitted_ids": ["task-1"],
                }
            }
        )
    )
    (child_dir / "model_patch.diff").write_text("diff --git a/a.py b/a.py\n")
    (run_dir / "hgm_metadata.jsonl").write_text(
        json.dumps(
            {
                "n_task_evals": 1,
                "nodes": [
                    {
                        "commit_id": "child_a",
                        "id": 1,
                        "parent_id": 0,
                        "mean_utility": 0.0,
                        "num_evals": 1,
                    }
                ],
            },
            indent=2,
        )
        + "\n"
        + json.dumps(
            {
                "n_task_evals": 2,
                "nodes": [
                    {
                        "commit_id": "child_b",
                        "id": 2,
                        "parent_id": 0,
                        "mean_utility": 1.0,
                        "num_evals": 1,
                    }
                ],
            },
            indent=2,
        )
        + "\n"
    )
    (run_dir / "hgm_outer.log").write_text(
        "Tool Response: ChatCompletion(model='openai/openai/gpt-5.5', "
        "usage=CompletionUsage(completion_tokens=20, prompt_tokens=100, total_tokens=120))"
    )
    config = tmp_path / "config.yaml"
    config.write_text("llm:\n  self_improve_llm: gpt-5.5\n")
    archive_dir = tmp_path / "archives" / "rollout"

    args = argparse.Namespace(
        archive_dir=str(archive_dir),
        run_dir=[str(run_dir)],
        config=str(config),
        no_canary=True,
        gpt55_input_usd_per_1m=10.0,
        gpt55_output_usd_per_1m=20.0,
    )

    assert hgm_nvidia_rollout.archive_rollout(args) == 0

    manifest = json.loads((archive_dir / "manifest.json").read_text())
    artifact_paths = {artifact["path"] for artifact in manifest["artifacts"]}
    assert "runs/smoke_run/hgm_metadata.jsonl" in artifact_paths
    assert "reports/performance_over_time.csv" in artifact_paths
    assert "reports/token_cost_ledger.csv" in artifact_paths
    assert (archive_dir.with_suffix(".tar.gz")).exists()
    assert hgm_nvidia_rollout.verify_archive_path(archive_dir, quiet=True) == 0

    best = json.loads((archive_dir / "reports" / "best_node.json").read_text())
    assert best["best_commit_id"] == "child_b"
    ledger = (archive_dir / "reports" / "token_cost_ledger.csv").read_text()
    assert "0.001400" in ledger


def test_parse_stage_spec():
    assert hgm_nvidia_rollout.parse_stage_spec("smoke:20") == ("smoke", 20, 4)
    assert hgm_nvidia_rollout.parse_stage_spec("trend_a:200:8") == ("trend_a", 200, 8)


def test_copy_into_archive_preserves_dangling_symlinks(tmp_path):
    source = tmp_path / "source"
    source.mkdir()
    broken = source / "image_build_dir"
    broken.symlink_to(tmp_path / "missing-target")
    (source / "metadata.json").write_text("{}")

    destination = tmp_path / "archive" / "source"

    hgm_nvidia_rollout.copy_into_archive(source, destination)

    archived_link = destination / "image_build_dir"
    assert archived_link.is_symlink()
    assert archived_link.readlink() == tmp_path / "missing-target"
    assert (destination / "metadata.json").read_text() == "{}"


def test_best_performance_row_ignores_infinite_zero_eval_nodes():
    rows = [
        {
            "run_id": "run",
            "checkpoint_index": 0,
            "best_commit_id": "fresh_child",
            "best_mean_utility": float("inf"),
            "best_num_evals": 0,
        },
        {
            "run_id": "run",
            "checkpoint_index": 1,
            "best_commit_id": "evaluated_child",
            "best_mean_utility": 0.5,
            "best_num_evals": 4,
        },
    ]

    assert hgm_nvidia_rollout.best_performance_row(rows)["best_commit_id"] == "evaluated_child"


def test_existing_archived_run_dirs_returns_existing_run_directories(tmp_path):
    archive_dir = tmp_path / "archive"
    runs_dir = archive_dir / "runs"
    (runs_dir / "smoke").mkdir(parents=True)
    (runs_dir / "trend_a").mkdir()
    (runs_dir / "README.txt").write_text("not a run")

    assert hgm_nvidia_rollout.existing_archived_run_dirs(archive_dir) == [
        str(runs_dir / "smoke"),
        str(runs_dir / "trend_a"),
    ]


def test_run_stage_records_worker_control_file(monkeypatch, tmp_path):
    class Completed:
        returncode = 0

    monkeypatch.setattr(hgm_nvidia_rollout.subprocess, "run", lambda *args, **kwargs: Completed())

    archive_dir = tmp_path / "archive"
    record = hgm_nvidia_rollout.run_stage(
        root=tmp_path,
        archive_dir=archive_dir,
        label="smoke",
        max_task_evals=20,
        max_workers=2,
        seed=42,
        config="config.yaml",
        extra_args=[],
    )

    expected = tmp_path / "output_hgm" / "archive_smoke" / "control" / "workers.json"
    assert record["worker_control_file"] == str(expected)

    saved = json.loads((archive_dir / "control" / "stage_smoke.json").read_text())
    assert saved["worker_control_file"] == str(expected)
