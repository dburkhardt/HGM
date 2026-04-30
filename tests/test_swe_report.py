from pathlib import Path
import sys

import pytest

from swe_bench import report


def test_make_report_propagates_worker_failures(monkeypatch, tmp_path):
    pred_dir = tmp_path / "predictions"
    pred_dir.mkdir()
    (pred_dir / "task.json").write_text(
        '{"instance_id":"task","model_name_or_path":"agent","model_patch":""}'
    )

    def fail_run_evals(*args, **kwargs):
        raise RuntimeError("evaluation failed")

    monkeypatch.setattr(report, "run_evals", fail_run_evals)
    monkeypatch.chdir(Path.cwd())

    with pytest.raises(RuntimeError, match="evaluation failed"):
        report.make_report(
            [str(pred_dir)],
            run_ids=["agent_0"],
            output_dir=str(tmp_path),
            num_eval_procs=1,
        )


def test_run_evals_uses_current_python_interpreter(monkeypatch, tmp_path):
    calls = []

    def fake_run(cmd, check, cwd):
        calls.append((cmd, check, cwd))

    monkeypatch.setattr(report.subprocess, "run", fake_run)

    report.run_evals(
        predictions_jsonl="/tmp/preds.jsonl",
        run_id="agent_0",
        dataset_name="dataset",
        root_dir="/repo",
        output_dir=str(tmp_path),
        num_eval_procs=1,
    )

    assert calls[0][0][0] == sys.executable
