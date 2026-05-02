from __future__ import annotations

from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from .archive_locator import ArchiveLocator
from .indexer import ArchiveIndexer
from .registry import RegistryStore
from .routers import archive, failures, lineage, nodes, performance, runs, stages
from .source_snapshots import SourceSnapshotMaterializer


def create_app(
    archive_dir: str | Path | None = None,
    output_root: str | Path | None = None,
    registry_path: str | Path | None = None,
) -> FastAPI:
    locator = ArchiveLocator(Path.cwd())
    resolved_archive = locator.resolve(archive_dir)
    resolved_output = locator.resolve_output_root(output_root)
    index = ArchiveIndexer(resolved_archive, resolved_output).build()
    registry_file = Path(registry_path) if registry_path else Path.cwd() / "webui_data" / "runs.json"
    registry = RegistryStore(registry_file).load_or_seed(resolved_archive, index)
    snapshot_cache = registry_file.parent / "source_snapshots"

    app = FastAPI(title="HGM Rollout Evidence Workbench")
    app.state.archive_dir = resolved_archive
    app.state.output_root = resolved_output
    app.state.index = index
    app.state.registry = registry
    app.state.registry_path = registry_file
    app.state.source_snapshots = SourceSnapshotMaterializer(resolved_archive, resolved_output, index, snapshot_cache)

    app.include_router(archive.router)
    app.include_router(stages.router)
    app.include_router(performance.router)
    app.include_router(lineage.router)
    app.include_router(nodes.router)
    app.include_router(failures.router)
    app.include_router(runs.router)

    frontend_dist = Path(__file__).resolve().parents[2] / "frontend" / "dist"
    if (frontend_dist / "index.html").exists():
        app.mount("/assets", StaticFiles(directory=frontend_dist / "assets"), name="assets")

        @app.get("/", include_in_schema=False)
        def frontend_index() -> FileResponse:
            return FileResponse(frontend_dist / "index.html")

        @app.get("/{path:path}", include_in_schema=False)
        def frontend_fallback(path: str) -> FileResponse:
            api_prefix = "api/"
            if path.startswith(api_prefix):
                raise HTTPException(status_code=404, detail="API route not found")
            return FileResponse(frontend_dist / "index.html")

    return app


app = create_app()
