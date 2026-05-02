#!/usr/bin/env python3
from __future__ import annotations

import argparse
import sys
from pathlib import Path


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Serve the HGM Rollout Evidence Workbench on one local port.",
    )
    parser.add_argument(
        "--archive-dir",
        type=Path,
        default=None,
        help="Path to the unpacked rollout archive. Defaults to HGM_ARCHIVE_DIR or the repo archive.",
    )
    parser.add_argument(
        "--output-root",
        type=Path,
        default=None,
        help="Optional output_hgm root for node artifacts that were not copied into the archive.",
    )
    parser.add_argument("--host", default="127.0.0.1", help="Bind host. Use 0.0.0.0 for SSH forwarding.")
    parser.add_argument("--port", type=int, default=8787, help="Bind port.")
    parser.add_argument("--log-level", default="info", help="Uvicorn log level.")
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    repo_webui = Path(__file__).resolve().parent
    backend = repo_webui / "backend"
    sys.path.insert(0, str(backend))

    import uvicorn
    from hgm_workbench.app import create_app

    app = create_app(archive_dir=args.archive_dir, output_root=args.output_root)
    uvicorn.run(app, host=args.host, port=args.port, log_level=args.log_level)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
