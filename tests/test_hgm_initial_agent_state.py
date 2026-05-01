import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "swe_bench" / "SWE-bench"))
import hgm


def test_initial_agent_is_complete_requires_full_subset_metadata(tmp_path):
    agent_dir = tmp_path / "default_agent"
    agent_dir.mkdir()
    (agent_dir / "metadata.json").write_text(
        json.dumps(
            {
                "overall_performance": {
                    "total_submitted_instances": 2,
                    "total_submitted_ids": ["task-a", "task-b"],
                }
            }
        )
    )

    assert hgm._initial_agent_is_complete(agent_dir, 2)
    assert not hgm._initial_agent_is_complete(agent_dir, 3)


def test_copy_initial_agent_replaces_existing_output(tmp_path):
    agent_dir = tmp_path / "initial_swe" / "default_agent"
    (agent_dir / "src").mkdir(parents=True)
    (agent_dir / "metadata.json").write_text("{}")
    output_dir = tmp_path / "output"
    (output_dir / "initial" / "stale").mkdir(parents=True)

    hgm._copy_initial_agent(agent_dir, output_dir)

    assert (output_dir / "initial" / "src").is_dir()
    assert not (output_dir / "initial" / "stale").exists()


def test_copy_initial_agent_preserves_dangling_symlinks(tmp_path):
    agent_dir = tmp_path / "initial_swe" / "default_agent"
    agent_dir.mkdir(parents=True)
    broken = agent_dir / "image_build_dir"
    broken.symlink_to(tmp_path / "missing-build-dir")
    (agent_dir / "metadata.json").write_text("{}")
    output_dir = tmp_path / "output"

    hgm._copy_initial_agent(agent_dir, output_dir)

    copied = output_dir / "initial" / "image_build_dir"
    assert copied.is_symlink()
    assert copied.readlink() == tmp_path / "missing-build-dir"
