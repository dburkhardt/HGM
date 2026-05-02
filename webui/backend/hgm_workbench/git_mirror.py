from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path
from typing import Any

from .indexer import ArchiveIndexer
from .models import ArchiveIndex, LineageGraph, NodeDetail
from .source_snapshots import SourceSnapshotMaterializer


def _write_json(path: Path, data: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(data, indent=2, sort_keys=True, default=str))


def _safe_segment(value: str) -> str:
    return "".join(char if char.isalnum() or char in "._-" else "_" for char in value)


def _copy_file(source: str | None, target: Path) -> bool:
    if not source:
        return False
    source_path = Path(source)
    if not source_path.exists() or not source_path.is_file():
        return False
    target.parent.mkdir(parents=True, exist_ok=True)
    shutil.copy2(source_path, target)
    return True


def _copy_source_tree(source: Path, target: Path) -> int:
    if target.exists():
        shutil.rmtree(target)
    shutil.copytree(source, target, ignore=shutil.ignore_patterns(".hgm_snapshot_status", "__pycache__", ".pytest_cache"))
    return sum(1 for path in target.rglob("*") if path.is_file())


def _node_detail(index: ArchiveIndex, run_id: str, commit_id: str) -> NodeDetail | None:
    return index.nodes.get(f"{run_id}:{commit_id}")


def _export_node(
    mirror_run_dir: Path,
    graph: LineageGraph,
    detail: NodeDetail,
    materializer: SourceSnapshotMaterializer,
) -> dict[str, Any]:
    node_dir = mirror_run_dir / "nodes" / f"{detail.node_id or 0:04d}_{_safe_segment(detail.commit_id)}"
    node_dir.mkdir(parents=True, exist_ok=True)
    _write_json(node_dir / "node.json", detail.model_dump(mode="json"))
    copied_artifacts = []
    for artifact_name in ["metadata.json", "self_evo.md", "self_improve.log", "model_patch.diff"]:
        if _copy_file(detail.artifact_paths.get(artifact_name), node_dir / artifact_name):
            copied_artifacts.append(artifact_name)

    root, applied, error = materializer.materialize(graph.run_id, detail.commit_id)
    file_count = _copy_source_tree(root, node_dir / "files")
    _write_json(
        node_dir / "source_snapshot.json",
        {
            "run_id": graph.run_id,
            "commit_id": detail.commit_id,
            "applied": applied,
            "error": error,
            "file_count": file_count,
            "source_root": str(root),
        },
    )
    return {
        "commit_id": detail.commit_id,
        "node_id": detail.node_id,
        "path": str(node_dir),
        "source_files": file_count,
        "copied_artifacts": copied_artifacts,
        "applied": applied,
        "error": error,
    }


def export_git_mirror(
    archive_dir: Path,
    mirror_dir: Path,
    output_root: Path | None = None,
    run_ids: list[str] | None = None,
    max_nodes: int | None = None,
    clean: bool = False,
    init_git: bool = False,
) -> dict[str, Any]:
    archive_dir = archive_dir.resolve()
    mirror_dir = mirror_dir.resolve()
    output_root = output_root.resolve() if output_root else None
    if clean and mirror_dir.exists():
        shutil.rmtree(mirror_dir)
    mirror_dir.mkdir(parents=True, exist_ok=True)

    index = ArchiveIndexer(archive_dir, output_root).build()
    materializer = SourceSnapshotMaterializer(archive_dir, output_root, index, mirror_dir / ".cache" / "source_snapshots")
    selected_runs = set(run_ids) if run_ids else set(index.lineage.keys())
    exported_runs = []

    _write_json(mirror_dir / "archive_summary.json", index.summary.model_dump(mode="json"))
    (mirror_dir / "README.md").write_text(
        "# HGM Source Mirror\n\n"
        "This repository is a Git-friendly mirror of HGM node source snapshots.\n"
        "Each node directory contains concise metadata, the model patch, and a reconstructed `files/` source tree.\n"
    )

    for run_id, graph in sorted(index.lineage.items()):
        if run_id not in selected_runs:
            continue
        run_dir = mirror_dir / "runs" / _safe_segment(run_id)
        run_dir.mkdir(parents=True, exist_ok=True)
        _write_json(run_dir / "lineage.json", graph.model_dump(mode="json"))
        node_exports = []
        for node in graph.nodes[: max_nodes or len(graph.nodes)]:
            detail = _node_detail(index, run_id, node.commit_id)
            if detail is None:
                continue
            node_exports.append(_export_node(run_dir, graph, detail, materializer))
        _write_json(
            run_dir / "run.json",
            {
                "run_id": run_id,
                "stage_label": graph.stage_label,
                "n_task_evals": graph.n_task_evals,
                "nodes_exported": len(node_exports),
            },
        )
        exported_runs.append({"run_id": run_id, "nodes": node_exports})

    summary = {
        "archive_dir": str(archive_dir),
        "mirror_dir": str(mirror_dir),
        "run_count": len(exported_runs),
        "node_count": sum(len(run["nodes"]) for run in exported_runs),
        "runs": exported_runs,
    }
    _write_json(mirror_dir / "mirror_manifest.json", summary)

    if init_git:
        subprocess.run(["git", "init"], cwd=mirror_dir, check=False, capture_output=True, text=True)
        subprocess.run(["git", "add", "."], cwd=mirror_dir, check=False, capture_output=True, text=True)
        subprocess.run(
            ["git", "commit", "-m", "Add HGM source mirror"],
            cwd=mirror_dir,
            check=False,
            capture_output=True,
            text=True,
        )

    return summary
