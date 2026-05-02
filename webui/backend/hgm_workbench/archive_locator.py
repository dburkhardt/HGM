from __future__ import annotations

import os
from pathlib import Path


DEFAULT_ARCHIVE_NAME = "hgm_nvidia_rollout_20260430T221349Z"


class ArchiveLocator:
    def __init__(self, start: Path | None = None) -> None:
        self.start = (start or Path.cwd()).resolve()

    def resolve(self, explicit: str | Path | None = None) -> Path:
        candidates: list[Path] = []
        if explicit:
            candidates.append(Path(explicit))
        if os.environ.get("HGM_ARCHIVE_DIR"):
            candidates.append(Path(os.environ["HGM_ARCHIVE_DIR"]))

        for root in [self.start, *self.start.parents]:
            candidates.append(root / "archives" / DEFAULT_ARCHIVE_NAME)
            if root.name == ".worktrees":
                candidates.append(root.parent / "archives" / DEFAULT_ARCHIVE_NAME)

        for candidate in candidates:
            resolved = candidate.expanduser().resolve()
            if (resolved / "manifest.json").exists():
                return resolved
        checked = ", ".join(str(path) for path in candidates[:6])
        raise FileNotFoundError(f"Could not find HGM archive. Checked: {checked}")

    def resolve_output_root(self, explicit: str | Path | None = None) -> Path | None:
        candidates: list[Path] = []
        if explicit:
            candidates.append(Path(explicit))
        if os.environ.get("HGM_OUTPUT_ROOT"):
            candidates.append(Path(os.environ["HGM_OUTPUT_ROOT"]))
        for root in [self.start, *self.start.parents]:
            candidates.append(root / "output_hgm")
            if root.name == ".worktrees":
                candidates.append(root.parent / "output_hgm")
        for candidate in candidates:
            resolved = candidate.expanduser().resolve()
            if resolved.exists():
                return resolved
        return None

