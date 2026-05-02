from pathlib import Path

from hgm_workbench.git_mirror import export_git_mirror
from test_indexer import write_minimal_archive


def test_export_git_mirror_writes_node_source_files(tmp_path: Path):
    archive = write_minimal_archive(tmp_path)
    mirror = tmp_path / "mirror"

    summary = export_git_mirror(
        archive_dir=archive,
        mirror_dir=mirror,
        run_ids=["rollout_trend_a"],
        clean=True,
    )

    node_dir = mirror / "runs" / "rollout_trend_a" / "nodes" / "0001_commit_a"
    assert summary["node_count"] == 1
    assert (node_dir / "node.json").exists()
    assert (node_dir / "model_patch.diff").exists()
    assert "return 'patched'" in (node_dir / "files" / "coding_agent.py").read_text()
    assert (mirror / "mirror_manifest.json").exists()
