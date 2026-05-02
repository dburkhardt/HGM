#!/usr/bin/env python3
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Export HGM node source snapshots into a Git-friendly mirror directory.")
    parser.add_argument("--archive-dir", type=Path, required=True, help="Unpacked HGM archive directory.")
    parser.add_argument("--output-root", type=Path, default=None, help="Optional output_hgm root.")
    parser.add_argument("--mirror-dir", type=Path, default=Path("webui_data/git_mirror"), help="Destination mirror directory.")
    parser.add_argument("--run-id", action="append", default=None, help="Run id to export. Repeat to export multiple runs.")
    parser.add_argument("--max-nodes", type=int, default=None, help="Limit nodes per run for smoke exports.")
    parser.add_argument("--clean", action="store_true", help="Delete the destination mirror directory before exporting.")
    parser.add_argument("--init-git", action="store_true", help="Run git init/add/commit in the mirror directory.")
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    repo_webui = Path(__file__).resolve().parent
    sys.path.insert(0, str(repo_webui / "backend"))

    from hgm_workbench.git_mirror import export_git_mirror

    summary = export_git_mirror(
        archive_dir=args.archive_dir,
        output_root=args.output_root,
        mirror_dir=args.mirror_dir,
        run_ids=args.run_id,
        max_nodes=args.max_nodes,
        clean=args.clean,
        init_git=args.init_git,
    )
    print(json.dumps(summary, indent=2, sort_keys=True))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
