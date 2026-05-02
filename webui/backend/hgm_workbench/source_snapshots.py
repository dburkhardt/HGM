from __future__ import annotations

import shutil
import subprocess
from pathlib import Path

from fastapi import HTTPException

from .models import ArchiveIndex, NodeDetail, NodeSourceContent, NodeSourceFile, NodeSourceSummary


GENERATED_DIRS = {
    ".git",
    ".mypy_cache",
    ".pytest_cache",
    ".ruff_cache",
    "__pycache__",
    "node_modules",
}
GENERATED_SUFFIXES = {".pyc", ".pyo", ".so", ".dylib", ".dll"}
TEXT_SUFFIXES = {
    ".cfg",
    ".css",
    ".csv",
    ".diff",
    ".html",
    ".ini",
    ".js",
    ".json",
    ".jsonl",
    ".log",
    ".md",
    ".py",
    ".sh",
    ".toml",
    ".ts",
    ".tsx",
    ".txt",
    ".yaml",
    ".yml",
}
LANGUAGES = {
    ".diff": "diff",
    ".js": "javascript",
    ".json": "json",
    ".jsonl": "json",
    ".md": "markdown",
    ".py": "python",
    ".sh": "shell",
    ".ts": "typescript",
    ".tsx": "tsx",
    ".yaml": "yaml",
    ".yml": "yaml",
}


class SourceSnapshotMaterializer:
    def __init__(self, archive_dir: Path, output_root: Path | None, index: ArchiveIndex, cache_dir: Path) -> None:
        self.archive_dir = archive_dir.resolve()
        self.output_root = output_root.resolve() if output_root else None
        self.index = index
        self.cache_dir = cache_dir.resolve()

    def summary(self, run_id: str, commit_id: str) -> NodeSourceSummary:
        root, applied, error = self.materialize(run_id, commit_id)
        return NodeSourceSummary(
            run_id=run_id,
            commit_id=commit_id,
            root_path=str(root),
            applied=applied,
            error=error,
            files=self._list_files(root),
        )

    def content(self, run_id: str, commit_id: str, path: str) -> NodeSourceContent:
        root, _, _ = self.materialize(run_id, commit_id)
        relative = self._validate_relative_path(path)
        candidate = (root / relative).resolve()
        try:
            candidate.relative_to(root)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail="Invalid source path") from exc
        if not candidate.exists() or not candidate.is_file():
            raise HTTPException(status_code=404, detail="Source file not found")
        size = candidate.stat().st_size
        kind = self._kind(candidate)
        language = LANGUAGES.get(candidate.suffix.lower())
        if kind == "binary":
            return NodeSourceContent(path=str(relative), size_bytes=size, kind=kind, language=language)
        text = candidate.read_text(errors="replace")
        truncated = len(text) > 200_000
        return NodeSourceContent(
            path=str(relative),
            size_bytes=size,
            kind=kind,
            language=language,
            content=text[:200_000] if truncated else text,
            truncated=truncated,
        )

    def materialize(self, run_id: str, commit_id: str) -> tuple[Path, bool, str | None]:
        detail = self._detail(run_id, commit_id)
        target = self.cache_dir / self._safe_segment(run_id) / self._safe_segment(commit_id)
        marker = target / ".hgm_snapshot_status"
        if marker.exists():
            status = marker.read_text(errors="replace").split("\n", 1)
            return target, status[0] == "applied", status[1] if len(status) > 1 and status[1] else None

        parent = self._parent_detail(run_id, detail)
        if parent is None:
            initial = self._initial_source_root(run_id)
            if initial is None:
                raise HTTPException(status_code=404, detail="Initial source snapshot not found")
            self._copy_source_tree(initial, target)
        else:
            parent_root, _, _ = self.materialize(run_id, parent.commit_id)
            self._copy_source_tree(parent_root, target)

        applied = True
        error = None
        patch_path = self._patch_path(run_id, commit_id)
        if patch_path is not None:
            result = subprocess.run(
                ["git", "apply", "--whitespace=nowarn", str(patch_path)],
                cwd=target,
                capture_output=True,
                text=True,
                check=False,
            )
            if result.returncode != 0:
                applied = False
                error = (result.stderr or result.stdout or "git apply failed").strip()[:1000]
        marker.write_text(f"{'applied' if applied else 'failed'}\n{error or ''}")
        return target, applied, error

    def _detail(self, run_id: str, commit_id: str) -> NodeDetail:
        detail = self.index.nodes.get(f"{run_id}:{commit_id}")
        if detail is None:
            raise HTTPException(status_code=404, detail="Node not found")
        return detail

    def _parent_detail(self, run_id: str, detail: NodeDetail) -> NodeDetail | None:
        if detail.parent_id in (None, 0):
            return None
        graph = self.index.lineage.get(run_id)
        parent = next((node for node in graph.nodes if node.id == detail.parent_id), None) if graph else None
        if parent is None:
            return None
        return self.index.nodes.get(f"{run_id}:{parent.commit_id}")

    def _candidate_run_roots(self, run_id: str) -> list[Path]:
        roots = [self.archive_dir / "runs" / run_id]
        if self.output_root:
            roots.append(self.output_root / run_id)
        return roots

    def _initial_source_root(self, run_id: str) -> Path | None:
        for root in self._candidate_run_roots(run_id):
            source = root / "initial" / "src"
            if source.exists() and source.is_dir():
                return source
        return None

    def _patch_path(self, run_id: str, commit_id: str) -> Path | None:
        for root in self._candidate_run_roots(run_id):
            patch = root / commit_id / "model_patch.diff"
            if patch.exists():
                return patch
        return None

    def _copy_source_tree(self, source: Path, target: Path) -> None:
        if target.exists():
            shutil.rmtree(target)
        shutil.copytree(source, target, ignore=shutil.ignore_patterns(*GENERATED_DIRS))

    def _list_files(self, root: Path) -> list[NodeSourceFile]:
        files = []
        for path in sorted(root.rglob("*")):
            if not path.is_file() or self._is_generated(path):
                continue
            relative = path.relative_to(root)
            kind = self._kind(path)
            files.append(
                NodeSourceFile(
                    path=str(relative),
                    name=path.name,
                    size_bytes=path.stat().st_size,
                    kind=kind,
                    language=LANGUAGES.get(path.suffix.lower()),
                )
            )
        return files

    def _kind(self, path: Path) -> str:
        size = path.stat().st_size
        if size > 1_000_000:
            return "large"
        if path.suffix.lower() in TEXT_SUFFIXES or path.name in {"Dockerfile", "LICENSE", "README", ".dockerignore"}:
            return "text"
        return "binary"

    def _is_generated(self, path: Path) -> bool:
        return (
            path.name == ".hgm_snapshot_status"
            or any(part in GENERATED_DIRS for part in path.parts)
            or path.suffix.lower() in GENERATED_SUFFIXES
        )

    def _validate_relative_path(self, path: str) -> Path:
        relative = Path(path)
        if relative.is_absolute() or ".." in relative.parts:
            raise HTTPException(status_code=400, detail="Invalid source path")
        return relative

    def _safe_segment(self, value: str) -> str:
        return "".join(char if char.isalnum() or char in "._-" else "_" for char in value)
