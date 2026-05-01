#!/usr/bin/env python3
"""Run and archive the NVIDIA HGM rollout.

The script intentionally uses only the Python standard library so it can run in
the same environment as the HGM entrypoint without adding dependencies.
"""

from __future__ import annotations

import argparse
import csv
import datetime as dt
import hashlib
import json
import math
import os
import re
import shutil
import subprocess
import sys
import tarfile
import time
import urllib.error
import urllib.request
from pathlib import Path
from typing import Any


NVIDIA_BASE_URL = "https://inference-api.nvidia.com/v1"
GPT55_MODEL_ID = "openai/openai/gpt-5.5"
NEMOTRON3_SUPER_MODEL_ID = "nvidia/nvidia/nemotron-3-super-v3"
MODEL_ALIASES = {
    "gpt-5.5": GPT55_MODEL_ID,
    GPT55_MODEL_ID: GPT55_MODEL_ID,
    "nemotron-3-super": NEMOTRON3_SUPER_MODEL_ID,
    NEMOTRON3_SUPER_MODEL_ID: NEMOTRON3_SUPER_MODEL_ID,
}
DEFAULT_STAGES = ["smoke:20:1", "trend_a:200:4", "trend_b:200:4"]
SKILL_PATH = Path("/home/ubuntu/.agents/skills/nvidia-inference/SKILL.md")


def repo_root() -> Path:
    return Path(__file__).resolve().parents[1]


def utc_now() -> dt.datetime:
    return dt.datetime.now(dt.timezone.utc).replace(microsecond=0)


def utc_stamp() -> str:
    return utc_now().strftime("%Y%m%dT%H%M%SZ")


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        for chunk in iter(lambda: handle.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def write_json(path: Path, payload: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(payload, indent=2, sort_keys=True) + "\n")


def json_safe_args(args: argparse.Namespace) -> dict[str, Any]:
    safe: dict[str, Any] = {}
    for key, value in vars(args).items():
        if callable(value):
            continue
        if isinstance(value, Path):
            safe[key] = str(value)
        else:
            safe[key] = value
    return safe


def run_capture(command: list[str], cwd: Path) -> dict[str, Any]:
    started = utc_now()
    proc = subprocess.run(
        command,
        cwd=str(cwd),
        text=True,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        check=False,
    )
    finished = utc_now()
    return {
        "command": command,
        "cwd": str(cwd),
        "started_at": started.isoformat(),
        "finished_at": finished.isoformat(),
        "returncode": proc.returncode,
        "stdout": proc.stdout,
        "stderr": proc.stderr,
    }


def first_api_key(environ: dict[str, str] | None = None) -> tuple[str | None, str | None]:
    environ = os.environ if environ is None else environ
    if environ.get("NVIDIA_API_KEY", "").startswith("sk-"):
        return "NVIDIA_API_KEY", environ["NVIDIA_API_KEY"]
    return None, None


def redacted_env_summary(environ: dict[str, str] | None = None) -> dict[str, Any]:
    environ = os.environ if environ is None else environ
    candidates = []
    value = environ.get("NVIDIA_API_KEY", "")
    digest = hashlib.sha256(value.encode("utf-8")).hexdigest()[:12] if value else ""
    candidates.append(
        {
            "name": "NVIDIA_API_KEY",
            "present": bool(value),
            "starts_with_sk": value.startswith("sk-"),
            "length": len(value),
            "sha256_prefix": digest,
        }
    )
    return {
        "generated_at": utc_now().isoformat(),
        "candidate_api_keys": candidates,
        "pricing_env": {
            "GPT55_INPUT_USD_PER_1M": environ.get("GPT55_INPUT_USD_PER_1M", ""),
            "GPT55_OUTPUT_USD_PER_1M": environ.get("GPT55_OUTPUT_USD_PER_1M", ""),
        },
    }


def canary_model(model_id: str, api_key: str | None, max_tokens: int = 32) -> dict[str, Any]:
    result: dict[str, Any] = {
        "model": model_id,
        "endpoint": f"{NVIDIA_BASE_URL}/chat/completions",
        "started_at": utc_now().isoformat(),
    }
    if not api_key:
        result.update({"status": "skipped", "reason": "no NVIDIA API key candidate found"})
        return result

    payload = json.dumps(
        {
            "model": model_id,
            "messages": [{"role": "user", "content": "Reply with ok."}],
            "max_tokens": max_tokens,
        }
    ).encode("utf-8")
    request = urllib.request.Request(
        f"{NVIDIA_BASE_URL}/chat/completions",
        data=payload,
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=60) as response:
            body = response.read().decode("utf-8", errors="replace")
            parsed = json.loads(body)
            result.update(
                {
                    "status": "ok",
                    "http_status": response.status,
                    "usage": parsed.get("usage", {}),
                    "response_id": parsed.get("id"),
                    "created": parsed.get("created"),
                }
            )
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="replace")
        result.update(
            {
                "status": "error",
                "http_status": exc.code,
                "error_body": body[:4000],
            }
        )
    except Exception as exc:  # pragma: no cover - depends on local network state
        result.update({"status": "error", "error": repr(exc)})
    finally:
        result["finished_at"] = utc_now().isoformat()
    return result


def parse_concatenated_json_objects(path: Path) -> list[dict[str, Any]]:
    if not path.exists():
        return []
    text = path.read_text(errors="replace")
    decoder = json.JSONDecoder()
    entries: list[dict[str, Any]] = []
    index = 0
    while index < len(text):
        while index < len(text) and text[index].isspace():
            index += 1
        if index >= len(text):
            break
        obj, end = decoder.raw_decode(text, index)
        if isinstance(obj, dict):
            entries.append(obj)
        index = end
    return entries


def performance_rows(run_dir: Path) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for checkpoint_index, entry in enumerate(
        parse_concatenated_json_objects(run_dir / "hgm_metadata.jsonl")
    ):
        nodes = entry.get("nodes", [])
        finite_nodes = [
            node
            for node in nodes
            if isinstance(node.get("mean_utility"), (int, float))
            and math.isfinite(node.get("mean_utility"))
        ]
        best = max(
            finite_nodes,
            key=lambda node: (node.get("mean_utility", -1), node.get("num_evals", 0)),
            default={},
        )
        rows.append(
            {
                "run_id": run_dir.name,
                "checkpoint_index": checkpoint_index,
                "n_task_evals": entry.get("n_task_evals", 0),
                "node_count": len(nodes),
                "total_node_evals": sum(node.get("num_evals", 0) for node in nodes),
                "best_commit_id": best.get("commit_id", ""),
                "best_parent_id": best.get("parent_id", ""),
                "best_mean_utility": best.get("mean_utility", ""),
                "best_num_evals": best.get("num_evals", ""),
            }
        )
    return rows


REPR_USAGE_RE = re.compile(r"CompletionUsage\((?P<body>[^)]*)\)", re.IGNORECASE)
JSON_USAGE_RE = re.compile(r'"usage"\s*:\s*\{(?P<body>[^{}]+)\}', re.IGNORECASE)
MODEL_RE = re.compile(
    r"(?:model|model_name_or_path)[\"'=:\s]+(?P<model>[A-Za-z0-9_.\\/-]+)",
    re.IGNORECASE,
)


def _extract_int(body: str, *names: str) -> int:
    for name in names:
        match = re.search(rf'"?{name}"?\s*[:=]\s*(\d+)', body, re.IGNORECASE)
        if match:
            return int(match.group(1))
    return 0


def infer_model_near(text: str, start: int) -> str:
    window = text[max(0, start - 1500) : min(len(text), start + 1500)]
    matches = list(MODEL_RE.finditer(window))
    if not matches:
        return ""
    return matches[-1].group("model").strip("\"'")


def cost_for_usage(
    model: str,
    input_tokens: int,
    output_tokens: int,
    input_usd_per_1m: float,
    output_usd_per_1m: float,
) -> tuple[float, str]:
    if "nemotron" in model.lower():
        return 0.0, "nemotron_free"
    if model in {"", GPT55_MODEL_ID, "gpt-5.5"} or "gpt-5.5" in model:
        if input_usd_per_1m == 0 and output_usd_per_1m == 0:
            return 0.0, "missing_gpt55_pricing"
        return (
            input_tokens / 1_000_000 * input_usd_per_1m
            + output_tokens / 1_000_000 * output_usd_per_1m,
            "estimated",
        )
    return 0.0, "unknown_model"


def token_cost_rows(
    run_dirs: list[Path],
    input_usd_per_1m: float,
    output_usd_per_1m: float,
) -> list[dict[str, Any]]:
    rows: list[dict[str, Any]] = []
    for run_dir in run_dirs:
        for path in sorted(run_dir.rglob("*")):
            if not path.is_file() or path.suffix.lower() not in {".log", ".md", ".json", ".jsonl"}:
                continue
            try:
                text = path.read_text(errors="replace")
            except OSError:
                continue
            rel = path.relative_to(run_dir)
            for match in REPR_USAGE_RE.finditer(text):
                body = match.group("body")
                input_tokens = _extract_int(body, "prompt_tokens", "input_tokens")
                output_tokens = _extract_int(body, "completion_tokens", "output_tokens")
                if input_tokens == 0 and output_tokens == 0:
                    continue
                model = infer_model_near(text, match.start())
                cost, status = cost_for_usage(
                    model, input_tokens, output_tokens, input_usd_per_1m, output_usd_per_1m
                )
                rows.append(
                    {
                        "run_id": run_dir.name,
                        "artifact": str(rel),
                        "model": model,
                        "phase": phase_from_path(path),
                        "input_tokens": input_tokens,
                        "output_tokens": output_tokens,
                        "estimated_billable_cost_usd": f"{cost:.6f}",
                        "cost_status": status,
                    }
                )
            for match in JSON_USAGE_RE.finditer(text):
                body = match.group("body")
                input_tokens = _extract_int(body, "prompt_tokens", "input_tokens")
                output_tokens = _extract_int(body, "completion_tokens", "output_tokens")
                if input_tokens == 0 and output_tokens == 0:
                    continue
                model = infer_model_near(text, match.start())
                cost, status = cost_for_usage(
                    model, input_tokens, output_tokens, input_usd_per_1m, output_usd_per_1m
                )
                rows.append(
                    {
                        "run_id": run_dir.name,
                        "artifact": str(rel),
                        "model": model,
                        "phase": phase_from_path(path),
                        "input_tokens": input_tokens,
                        "output_tokens": output_tokens,
                        "estimated_billable_cost_usd": f"{cost:.6f}",
                        "cost_status": status,
                    }
                )
    return rows


def phase_from_path(path: Path) -> str:
    name = str(path).lower()
    if "self_improve" in name or "self_evo" in name:
        return "self_improve"
    if "prediction" in name or "docker.log" in name:
        return "downstream_eval"
    if "hgm_outer" in name:
        return "outer_loop"
    return "unknown"


def write_csv(path: Path, rows: list[dict[str, Any]], fieldnames: list[str]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fieldnames)
        writer.writeheader()
        for row in rows:
            writer.writerow({name: row.get(name, "") for name in fieldnames})


def copy_into_archive(source: Path, destination: Path) -> None:
    if not source.exists():
        return
    if source.resolve() == destination.resolve():
        return
    if source.is_dir():
        if destination.exists():
            shutil.rmtree(destination)
        shutil.copytree(source, destination, symlinks=True)
    else:
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(source, destination)


def artifact_entries(archive_dir: Path) -> list[dict[str, Any]]:
    entries = []
    for path in sorted(archive_dir.rglob("*")):
        if not path.is_file():
            continue
        rel = path.relative_to(archive_dir)
        if rel == Path("manifest.json"):
            continue
        entries.append(
            {
                "path": str(rel),
                "size_bytes": path.stat().st_size,
                "sha256": sha256_file(path),
            }
        )
    return entries


def stage_config_from_command(command: list[str]) -> dict[str, Any]:
    result: dict[str, Any] = {}
    key = None
    for token in command:
        if token.startswith("--"):
            key = token[2:].replace("-", "_")
            result[key] = True
        elif key:
            result[key] = token
            key = None
    return result


def run_infos(archive_dir: Path, run_dirs: list[Path]) -> list[dict[str, Any]]:
    control_dir = archive_dir / "control"
    stage_records = {}
    for path in sorted(control_dir.glob("stage_*.json")):
        try:
            payload = json.loads(path.read_text())
        except json.JSONDecodeError:
            continue
        output_dir = payload.get("output_dir", "")
        if output_dir:
            stage_records[Path(output_dir).name] = payload
    infos = []
    for run_dir in run_dirs:
        record = stage_records.get(run_dir.name, {})
        command = record.get("command", [])
        parsed = stage_config_from_command(command) if isinstance(command, list) else {}
        infos.append(
            {
                "run_id": run_dir.name,
                "artifact_path": f"runs/{run_dir.name}",
                "source_path": str(record.get("output_dir", run_dir)),
                "worker_control_file": record.get(
                    "worker_control_file",
                    str(Path(record.get("output_dir", run_dir)) / "control" / "workers.json"),
                ),
                "stage_label": record.get("stage_label", ""),
                "task_subset": "swe_bench/subsets/small.json+swe_bench/subsets/medium.json",
                "seed": parsed.get("seed", record.get("seed", "")),
                "evaluation_budget": parsed.get("max_task_evals", record.get("max_task_evals", "")),
                "model_ids": {
                    "self_improve_llm": GPT55_MODEL_ID,
                    "diagnose_llm": GPT55_MODEL_ID,
                    "downstream_llm": NEMOTRON3_SUPER_MODEL_ID,
                },
            }
        )
    return infos


def write_archive_readme(
    archive_dir: Path,
    run_dirs: list[Path],
    perf_rows: list[dict[str, Any]],
    ledger_rows: list[dict[str, Any]],
) -> None:
    best = best_performance_row(perf_rows)
    total_cost = sum(float(row.get("estimated_billable_cost_usd", 0) or 0) for row in ledger_rows)
    lines = [
        "# NVIDIA HGM Rollout Archive",
        "",
        f"- Created: {utc_now().isoformat()}",
        f"- Endpoint: `{NVIDIA_BASE_URL}`",
        f"- Meta/diagnosis model: `{GPT55_MODEL_ID}`",
        f"- Downstream model: `{NEMOTRON3_SUPER_MODEL_ID}` (marked free in ledger)",
        f"- Runs archived: {len(run_dirs)}",
        f"- Estimated billable spend in parsed logs: ${total_cost:.2f}",
        "",
        "## Chronology",
        "",
    ]
    if run_dirs:
        for run_dir in run_dirs:
            lines.append(f"- `{run_dir.name}`")
    else:
        lines.append("- No HGM run directories were provided when this archive was generated.")
    lines.extend(["", "## Best Found Node", ""])
    if best:
        lines.append(
            f"- Run `{best['run_id']}` checkpoint `{best['checkpoint_index']}`: "
            f"`{best['best_commit_id']}` with mean utility `{best['best_mean_utility']}` "
            f"over `{best['best_num_evals']}` evals."
        )
    else:
        lines.append("- No `hgm_metadata.jsonl` performance checkpoints were found.")
    lines.extend(
        [
            "",
            "## Key Artifacts",
            "",
            "- `control/config.yaml`: rollout config snapshot.",
            "- `control/git.json`: commit and worktree status.",
            "- `control/env_summary.json`: redacted credential and pricing summary.",
            "- `control/nvidia-inference.SKILL.md`: NVIDIA inference skill snapshot.",
            "- `control/TROUBLESHOOTING.md`: operational issue log and fixes.",
            "- `control/PARALLEL_AGENT_PROMPT.md`: prompt for an independent oversight agent.",
            "- `reports/performance_over_time.csv`: parsed HGM checkpoint trend table.",
            "- `reports/token_cost_ledger.csv`: parsed token/cost ledger; Nemotron rows are $0.",
            "- `manifest.json`: SHA256 manifest for archive verification.",
            "",
            "## Reproduction",
            "",
            "Use the stage records under `control/stage_*.json` for exact commands. "
            "The default rollout command shape is:",
            "",
            "```bash",
            "python3 scripts/hgm_nvidia_rollout.py run --stage smoke:20:1",
            "```",
            "",
            "Verify this archive with:",
            "",
            "```bash",
            f"python3 scripts/hgm_nvidia_rollout.py verify --archive-dir {archive_dir}",
            "```",
            "",
        ]
    )
    (archive_dir / "README.md").write_text("\n".join(lines))


def best_performance_row(rows: list[dict[str, Any]]) -> dict[str, Any] | None:
    scored = []
    for row in rows:
        try:
            mean_utility = float(row.get("best_mean_utility"))
        except (TypeError, ValueError):
            continue
        if math.isfinite(mean_utility):
            scored.append(row)
    if not scored:
        return None
    return max(
        scored,
        key=lambda row: (
            float(row.get("best_mean_utility") or 0),
            int(row.get("best_num_evals") or 0),
        ),
    )


def create_tarball(archive_dir: Path) -> Path:
    tarball = archive_dir.with_suffix(".tar.gz")
    if tarball.exists():
        tarball.unlink()
    with tarfile.open(tarball, "w:gz") as tar:
        tar.add(archive_dir, arcname=archive_dir.name)
    return tarball


def archive_rollout(args: argparse.Namespace) -> int:
    root = repo_root()
    archive_dir = Path(args.archive_dir).resolve()
    archive_dir.mkdir(parents=True, exist_ok=True)
    (archive_dir / "control").mkdir(exist_ok=True)
    (archive_dir / "reports").mkdir(exist_ok=True)
    (archive_dir / "runs").mkdir(exist_ok=True)

    run_dirs = [Path(path).resolve() for path in args.run_dir]
    archived_run_dirs: list[Path] = []
    for run_dir in run_dirs:
        if not run_dir.exists():
            raise FileNotFoundError(f"Run directory does not exist: {run_dir}")
        destination = archive_dir / "runs" / run_dir.name
        copy_into_archive(run_dir, destination)
        archived_run_dirs.append(destination)

    config_path = Path(args.config)
    if not config_path.is_absolute():
        config_path = root / config_path
    copy_into_archive(config_path.resolve(), archive_dir / "control" / "config.yaml")
    if SKILL_PATH.exists():
        copy_into_archive(SKILL_PATH, archive_dir / "control" / "nvidia-inference.SKILL.md")
    for doc_name in ("TROUBLESHOOTING.md", "PARALLEL_AGENT_PROMPT.md"):
        doc_path = root / doc_name
        if doc_path.exists():
            copy_into_archive(doc_path, archive_dir / "control" / doc_name)

    git = {
        "rev_parse_head": run_capture(["git", "rev-parse", "HEAD"], root),
        "status_short": run_capture(["git", "status", "--short"], root),
    }
    write_json(archive_dir / "control" / "git.json", git)
    write_json(archive_dir / "control" / "env_summary.json", redacted_env_summary())
    write_json(
        archive_dir / "control" / "model_aliases.json",
        {"base_url": NVIDIA_BASE_URL, "aliases": MODEL_ALIASES},
    )
    write_json(
        archive_dir / "control" / "archive_args.json",
        {"argv": sys.argv, "parsed": json_safe_args(args), "generated_at": utc_now().isoformat()},
    )

    if not args.no_canary:
        key_name, api_key = first_api_key()
        canaries = {
            "api_key_name": key_name,
            "results": [
                canary_model(GPT55_MODEL_ID, api_key),
                canary_model(NEMOTRON3_SUPER_MODEL_ID, api_key),
            ],
        }
        write_json(archive_dir / "control" / "endpoint_canaries.json", canaries)

    perf_rows = []
    for run_dir in archived_run_dirs:
        perf_rows.extend(performance_rows(run_dir))
    write_csv(
        archive_dir / "reports" / "performance_over_time.csv",
        perf_rows,
        [
            "run_id",
            "checkpoint_index",
            "n_task_evals",
            "node_count",
            "total_node_evals",
            "best_commit_id",
            "best_parent_id",
            "best_mean_utility",
            "best_num_evals",
        ],
    )
    write_json(archive_dir / "reports" / "best_node.json", best_performance_row(perf_rows) or {})

    ledger_rows = token_cost_rows(
        archived_run_dirs,
        input_usd_per_1m=args.gpt55_input_usd_per_1m,
        output_usd_per_1m=args.gpt55_output_usd_per_1m,
    )
    write_csv(
        archive_dir / "reports" / "token_cost_ledger.csv",
        ledger_rows,
        [
            "run_id",
            "artifact",
            "model",
            "phase",
            "input_tokens",
            "output_tokens",
            "estimated_billable_cost_usd",
            "cost_status",
        ],
    )

    write_archive_readme(archive_dir, archived_run_dirs, perf_rows, ledger_rows)
    manifest = {
        "schema_version": 1,
        "created_at": utc_now().isoformat(),
        "archive_dir": str(archive_dir),
        "base_url": NVIDIA_BASE_URL,
        "model_aliases": MODEL_ALIASES,
        "runs": run_infos(archive_dir, archived_run_dirs),
        "artifacts": artifact_entries(archive_dir),
    }
    write_json(archive_dir / "manifest.json", manifest)
    tarball = create_tarball(archive_dir)
    print(f"Archive written: {archive_dir}")
    print(f"Tarball written: {tarball}")
    return verify_archive_path(archive_dir, quiet=False)


def parse_stage_spec(spec: str) -> tuple[str, int, int]:
    parts = spec.split(":")
    if len(parts) not in {2, 3}:
        raise argparse.ArgumentTypeError("stage must be label:max_task_evals[:max_workers]")
    label = parts[0]
    try:
        max_task_evals = int(parts[1])
        max_workers = int(parts[2]) if len(parts) == 3 else 4
    except ValueError as exc:
        raise argparse.ArgumentTypeError(str(exc)) from exc
    if not label or max_task_evals <= 0 or max_workers <= 0:
        raise argparse.ArgumentTypeError("stage label, evals, and workers must be positive")
    return label, max_task_evals, max_workers


def run_stage(
    root: Path,
    archive_dir: Path,
    label: str,
    max_task_evals: int,
    max_workers: int,
    seed: int,
    config: str,
    extra_args: list[str],
) -> dict[str, Any]:
    output_dir = root / "output_hgm" / f"{archive_dir.name}_{label}"
    command = [
        sys.executable,
        str(root / "hgm.py"),
        "--config",
        config,
        "--self_improve_llm",
        "gpt-5.5",
        "--diagnose_llm",
        "gpt-5.5",
        "--downstream_llm",
        "nemotron-3-super",
        "--alpha",
        "0.6",
        "--beta",
        "1.0",
        "--no_cool_down",
        "--max_task_evals",
        str(max_task_evals),
        "--max_workers",
        str(max_workers),
        "--seed",
        str(seed),
        "--output_dir",
        str(output_dir),
    ] + extra_args
    record = {
        "stage_label": label,
        "max_task_evals": max_task_evals,
        "max_workers": max_workers,
        "seed": seed,
        "output_dir": str(output_dir),
        "worker_control_file": str(output_dir / "control" / "workers.json"),
        "command": command,
        "started_at": utc_now().isoformat(),
    }
    control_dir = archive_dir / "control"
    control_dir.mkdir(parents=True, exist_ok=True)
    write_json(control_dir / f"stage_{label}.json", record)
    log_path = control_dir / f"stage_{label}.log"
    with log_path.open("w") as log:
        process = subprocess.run(
            command,
            cwd=str(root),
            text=True,
            stdout=log,
            stderr=subprocess.STDOUT,
            check=False,
        )
    record["finished_at"] = utc_now().isoformat()
    record["returncode"] = process.returncode
    write_json(control_dir / f"stage_{label}.json", record)
    return record


def existing_archived_run_dirs(archive_dir: Path) -> list[str]:
    runs_dir = archive_dir / "runs"
    if not runs_dir.exists():
        return []
    return [str(path) for path in sorted(runs_dir.iterdir()) if path.is_dir()]


def run_rollout(args: argparse.Namespace) -> int:
    root = repo_root()
    archive_dir = Path(args.archive_dir or (root / "archives" / f"hgm_nvidia_rollout_{utc_stamp()}"))
    archive_dir = archive_dir.resolve()
    archive_dir.mkdir(parents=True, exist_ok=True)
    stages = [parse_stage_spec(spec) for spec in (args.stage or DEFAULT_STAGES)]

    key_name, api_key = first_api_key()
    write_json(
        archive_dir / "control" / "endpoint_canaries.json",
        {
            "api_key_name": key_name,
            "results": [
                canary_model(GPT55_MODEL_ID, api_key),
                canary_model(NEMOTRON3_SUPER_MODEL_ID, api_key),
            ],
        },
    )

    completed_run_dirs: list[str] = existing_archived_run_dirs(archive_dir)
    for offset, (label, max_task_evals, max_workers) in enumerate(stages):
        stage_seed = args.seed + offset
        record = run_stage(
            root=root,
            archive_dir=archive_dir,
            label=label,
            max_task_evals=max_task_evals,
            max_workers=max_workers,
            seed=stage_seed,
            config=args.config,
            extra_args=args.hgm_arg,
        )
        completed_run_dirs.append(record["output_dir"])
        archive_args = argparse.Namespace(
            archive_dir=str(archive_dir),
            run_dir=completed_run_dirs,
            config=args.config,
            no_canary=True,
            gpt55_input_usd_per_1m=args.gpt55_input_usd_per_1m,
            gpt55_output_usd_per_1m=args.gpt55_output_usd_per_1m,
        )
        archive_rollout(archive_args)
        if record["returncode"] != 0:
            print(f"Stopping after failed stage {label}; see control/stage_{label}.log")
            return record["returncode"]
        estimated = parsed_archive_cost(archive_dir)
        if estimated >= args.max_billable_usd:
            print(f"Stopping at ${estimated:.2f}, which reached budget stop ${args.max_billable_usd:.2f}")
            break
    return 0


def parsed_archive_cost(archive_dir: Path) -> float:
    ledger = archive_dir / "reports" / "token_cost_ledger.csv"
    if not ledger.exists():
        return 0.0
    with ledger.open(newline="") as handle:
        return sum(
            float(row.get("estimated_billable_cost_usd", 0) or 0)
            for row in csv.DictReader(handle)
        )


def verify_archive_path(archive_dir: Path, quiet: bool) -> int:
    manifest_path = archive_dir / "manifest.json"
    if not manifest_path.exists():
        print(f"Missing manifest: {manifest_path}", file=sys.stderr)
        return 1
    manifest = json.loads(manifest_path.read_text())
    failures = []
    for artifact in manifest.get("artifacts", []):
        path = archive_dir / artifact["path"]
        if not path.exists():
            failures.append(f"missing {artifact['path']}")
            continue
        if path.stat().st_size != artifact["size_bytes"]:
            failures.append(f"size mismatch {artifact['path']}")
            continue
        actual = sha256_file(path)
        if actual != artifact["sha256"]:
            failures.append(f"sha256 mismatch {artifact['path']}")
    if failures:
        for failure in failures:
            print(failure, file=sys.stderr)
        return 1
    if not quiet:
        print(f"Verified {len(manifest.get('artifacts', []))} artifacts in {archive_dir}")
    return 0


def verify_archive(args: argparse.Namespace) -> int:
    return verify_archive_path(Path(args.archive_dir).resolve(), quiet=False)


def add_common_archive_args(parser: argparse.ArgumentParser) -> None:
    parser.add_argument("--config", default="config.yaml", help="Config snapshot to archive.")
    parser.add_argument(
        "--gpt55-input-usd-per-1m",
        type=float,
        default=float(os.environ.get("GPT55_INPUT_USD_PER_1M", "0") or 0),
        help="GPT-5.5 input-token price for ledger estimates.",
    )
    parser.add_argument(
        "--gpt55-output-usd-per-1m",
        type=float,
        default=float(os.environ.get("GPT55_OUTPUT_USD_PER_1M", "0") or 0),
        help="GPT-5.5 output-token price for ledger estimates.",
    )


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description=__doc__)
    subparsers = parser.add_subparsers(dest="command", required=True)

    run_parser = subparsers.add_parser("run", help="Run staged HGM jobs and archive after each stage.")
    run_parser.add_argument("--archive-dir", default="", help="Archive directory to create.")
    run_parser.add_argument(
        "--stage",
        action="append",
        help="Stage spec label:max_task_evals[:max_workers]. Defaults to smoke/trend ladder.",
    )
    run_parser.add_argument("--seed", type=int, default=42, help="Base seed; each stage increments it.")
    run_parser.add_argument("--max-billable-usd", type=float, default=900.0)
    run_parser.add_argument(
        "--hgm-arg",
        action="append",
        default=[],
        help="Additional raw argument appended to hgm.py. Repeat for each token.",
    )
    add_common_archive_args(run_parser)
    run_parser.set_defaults(func=run_rollout)

    archive_parser = subparsers.add_parser("archive", help="Archive existing HGM run directories.")
    archive_parser.add_argument("--archive-dir", required=True)
    archive_parser.add_argument("--run-dir", action="append", default=[], help="HGM output directory to copy.")
    archive_parser.add_argument("--no-canary", action="store_true", help="Skip live endpoint canaries.")
    add_common_archive_args(archive_parser)
    archive_parser.set_defaults(func=archive_rollout)

    verify_parser = subparsers.add_parser("verify", help="Verify archive manifest SHA256 entries.")
    verify_parser.add_argument("--archive-dir", required=True)
    verify_parser.set_defaults(func=verify_archive)

    return parser


def main(argv: list[str] | None = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)
    started = time.time()
    try:
        return args.func(args)
    finally:
        elapsed = time.time() - started
        if getattr(args, "command", "") in {"run", "archive", "verify"}:
            print(f"Elapsed: {elapsed:.1f}s")


if __name__ == "__main__":
    raise SystemExit(main())
