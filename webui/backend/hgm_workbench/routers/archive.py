from __future__ import annotations

from pathlib import Path

from fastapi import APIRouter, HTTPException, Request
from fastapi.responses import PlainTextResponse

from ..models import ArchiveFile, ArchiveSummary

router = APIRouter(prefix="/api/archive", tags=["archive"])


@router.get("/summary", response_model=ArchiveSummary)
def summary(request: Request) -> ArchiveSummary:
    return request.app.state.index.summary


@router.get("/files", response_model=list[ArchiveFile])
def files(request: Request) -> list[ArchiveFile]:
    return request.app.state.index.files


@router.get("/file", response_class=PlainTextResponse)
def file_content(request: Request, path: str) -> str:
    archive_dir: Path = request.app.state.archive_dir
    output_root: Path | None = request.app.state.output_root
    roots = [archive_dir]
    if output_root is not None:
        roots.append(output_root)

    relative = Path(path)
    if relative.is_absolute() or ".." in relative.parts:
        raise HTTPException(status_code=400, detail="Invalid archive path")

    for root in roots:
        candidate = (root / relative).resolve()
        try:
            candidate.relative_to(root)
        except ValueError:
            continue
        if candidate.exists() and candidate.is_file():
            if candidate.stat().st_size > 2_000_000:
                raise HTTPException(status_code=413, detail="File too large for inline preview")
            return candidate.read_text(errors="replace")
    raise HTTPException(status_code=404, detail="File not found")

