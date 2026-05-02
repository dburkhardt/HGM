import subprocess
import sys
from pathlib import Path


def test_run_workbench_help_lists_runtime_options():
    repo_root = Path(__file__).resolve().parents[3]
    result = subprocess.run(
        [sys.executable, "webui/run_workbench.py", "--help"],
        cwd=repo_root,
        check=False,
        capture_output=True,
        text=True,
    )

    assert result.returncode == 0
    assert "--archive-dir" in result.stdout
    assert "--output-root" in result.stdout
    assert "--port" in result.stdout
