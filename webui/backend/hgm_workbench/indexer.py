from __future__ import annotations

import csv
import json
import math
import re
from collections import defaultdict
from pathlib import Path
from typing import Any

from .json_stream import parse_json_objects
from .models import (
    ArchiveFile,
    ArchiveIndex,
    ArchiveSummary,
    DiffSummary,
    FailureEvent,
    LineageEdge,
    LineageGraph,
    LineageNode,
    NodeDetail,
    PerformancePoint,
    StageSummary,
)


STAGE_DESCRIPTIONS = {
    "smoke": "End-to-end shakedown.",
    "trend_a": "First real trend run.",
    "trend_b": "Full variance/trend run and archived best-node source.",
    "trend_c": "Partial run; planned for 250 evals but ended at 33 due to a JSON metadata issue.",
    "trend_d": "Second full variance/trend run.",
}


def stage_label_from_run_id(run_id: str) -> str:
    for label in ["trend_a", "trend_b", "trend_c", "trend_d", "smoke"]:
        if run_id.endswith(f"_{label}") or run_id == label:
            return label
    return run_id.rsplit("_", 1)[-1]


def finite_float(value: Any) -> float | None:
    try:
        number = float(value)
    except (TypeError, ValueError):
        return None
    return number if math.isfinite(number) else None


def optional_int(value: Any) -> int | None:
    if value in (None, ""):
        return None
    try:
        return int(float(value))
    except (TypeError, ValueError):
        return None


def read_json(path: Path, default: Any) -> Any:
    if not path.exists():
        return default
    try:
        return json.loads(path.read_text())
    except json.JSONDecodeError:
        return default


class ArchiveIndexer:
    def __init__(self, archive_dir: Path, output_root: Path | None = None) -> None:
        self.archive_dir = archive_dir.resolve()
        self.output_root = output_root.resolve() if output_root else None

    def build(self) -> ArchiveIndex:
        manifest = read_json(self.archive_dir / "manifest.json", {"artifacts": []})
        files = self._files(manifest)
        best_node = read_json(self.archive_dir / "reports" / "best_node.json", {})
        performance = self._performance()
        lineage = self._lineage(best_node)
        stages = self._stages(lineage)
        failures = self._failures()
        nodes = self._node_details(lineage, best_node)
        summary = self._summary(manifest, best_node, stages, performance)
        return ArchiveIndex(
            summary=summary,
            stages=stages,
            performance=performance,
            lineage=lineage,
            nodes=nodes,
            failures=failures,
            files=files,
        )

    def _summary(
        self,
        manifest: dict[str, Any],
        best_node: dict[str, Any],
        stages: list[StageSummary],
        performance: list[PerformancePoint],
    ) -> ArchiveSummary:
        readme = (self.archive_dir / "README.md").read_text() if (self.archive_dir / "README.md").exists() else ""
        spend_match = re.search(r"Estimated billable spend.*?\$([0-9.]+)", readme)
        generated_match = re.search(r"Created:\s*([^\n]+)", readme)
        ledger_cost = self._ledger_cost()
        spend = ledger_cost if ledger_cost else float(spend_match.group(1)) if spend_match else 0.0
        tarball = self.archive_dir.with_suffix(".tar.gz")
        warnings = []
        if any(stage.label == "trend_c" and stage.actual_evals and stage.planned_evals and stage.actual_evals < stage.planned_evals for stage in stages):
            warnings.append("trend_c is partial: 33 of 250 planned evals completed.")
        if optional_int(best_node.get("best_num_evals")) and optional_int(best_node.get("best_num_evals")) < 10:
            warnings.append("Archived best node is low-confidence because it has fewer than 10 evals.")
        return ArchiveSummary(
            archive_dir=str(self.archive_dir),
            tarball_path=str(tarball) if tarball.exists() else None,
            verified_artifacts=len(manifest.get("artifacts", [])),
            estimated_billable_usd=spend,
            run_count=len(stages),
            best_run_id=best_node.get("run_id"),
            best_commit_id=best_node.get("best_commit_id"),
            best_mean_utility=finite_float(best_node.get("best_mean_utility")),
            best_num_evals=optional_int(best_node.get("best_num_evals")),
            generated_at=generated_match.group(1).strip() if generated_match else None,
            warnings=warnings,
        )

    def _ledger_cost(self) -> float:
        path = self.archive_dir / "reports" / "token_cost_ledger.csv"
        if not path.exists():
            return 0.0
        with path.open(newline="") as handle:
            return sum(
                float(row.get("estimated_billable_cost_usd", 0) or 0)
                for row in csv.DictReader(handle)
            )

    def _files(self, manifest: dict[str, Any]) -> list[ArchiveFile]:
        files = []
        for artifact in manifest.get("artifacts", []):
            size = int(artifact.get("size_bytes") or 0)
            path = str(artifact.get("path") or "")
            suffix = Path(path).suffix.lower()
            text_suffixes = {".txt", ".md", ".json", ".jsonl", ".csv", ".log", ".diff", ".yaml", ".yml"}
            kind = "large" if size > 1_000_000 else "text" if suffix in text_suffixes else "binary"
            files.append(
                ArchiveFile(
                    path=path,
                    size_bytes=size,
                    sha256=artifact.get("sha256"),
                    kind=kind,
                )
            )
        return files

    def _performance(self) -> list[PerformancePoint]:
        path = self.archive_dir / "reports" / "performance_over_time.csv"
        if not path.exists():
            return []
        rows: list[PerformancePoint] = []
        with path.open(newline="") as handle:
            for row in csv.DictReader(handle):
                run_id = row["run_id"]
                stage_label = stage_label_from_run_id(run_id)
                best_num_evals = optional_int(row.get("best_num_evals"))
                rows.append(
                    PerformancePoint(
                        run_id=run_id,
                        stage_label=stage_label,
                        checkpoint_index=optional_int(row.get("checkpoint_index")) or 0,
                        n_task_evals=optional_int(row.get("n_task_evals")) or 0,
                        node_count=optional_int(row.get("node_count")) or 0,
                        total_node_evals=optional_int(row.get("total_node_evals")) or 0,
                        best_commit_id=row.get("best_commit_id") or None,
                        best_parent_id=optional_int(row.get("best_parent_id")),
                        best_mean_utility=finite_float(row.get("best_mean_utility")),
                        best_num_evals=best_num_evals,
                        low_confidence=bool(best_num_evals is not None and best_num_evals < 10),
                        partial_stage=stage_label == "trend_c",
                    )
                )
        return rows

    def _lineage(self, best_node: dict[str, Any]) -> dict[str, LineageGraph]:
        graphs: dict[str, LineageGraph] = {}
        best_run_id = best_node.get("run_id")
        best_commit = best_node.get("best_commit_id")
        for metadata_path in sorted((self.archive_dir / "runs").glob("*/hgm_metadata.jsonl")):
            run_id = metadata_path.parent.name
            objects = list(parse_json_objects(metadata_path.read_text()))
            last = objects[-1] if objects else {"nodes": [], "n_task_evals": 0}
            nodes = []
            edges = []
            for raw_node in last.get("nodes", []):
                node_id = int(raw_node["id"])
                parent_id = raw_node.get("parent_id")
                commit_id = str(raw_node.get("commit_id") or f"node-{node_id}")
                utility = finite_float(raw_node.get("mean_utility"))
                evals = optional_int(raw_node.get("num_evals")) or 0
                nodes.append(
                    LineageNode(
                        id=node_id,
                        parent_id=optional_int(parent_id),
                        commit_id=commit_id,
                        mean_utility=utility,
                        num_evals=evals,
                        low_confidence=evals < 10,
                        selected_best=run_id == best_run_id and commit_id == best_commit,
                        robust_candidate=evals >= 50 and utility is not None,
                    )
                )
                if parent_id not in (None, ""):
                    edges.append(LineageEdge(source=int(parent_id), target=node_id))
            graphs[run_id] = LineageGraph(
                run_id=run_id,
                stage_label=stage_label_from_run_id(run_id),
                n_task_evals=optional_int(last.get("n_task_evals")) or 0,
                nodes=nodes,
                edges=edges,
            )
        return graphs

    def _stages(self, lineage: dict[str, LineageGraph]) -> list[StageSummary]:
        stages = []
        lineage_by_label = {graph.stage_label: graph for graph in lineage.values()}
        for stage_path in sorted((self.archive_dir / "control").glob("stage_*.json")):
            raw = read_json(stage_path, {})
            label = raw.get("stage_label") or stage_path.stem.replace("stage_", "")
            graph = lineage_by_label.get(label)
            planned = optional_int(raw.get("max_task_evals"))
            actual = graph.n_task_evals if graph else None
            caveats = []
            if actual is not None and planned is not None and actual < planned:
                caveats.append(f"Partial: completed {actual} of {planned} planned evals.")
            if label == "trend_c":
                caveats.append("Ended early after a JSON metadata decode issue.")
            stages.append(
                StageSummary(
                    label=label,
                    run_id=graph.run_id if graph else None,
                    description=STAGE_DESCRIPTIONS.get(label, "HGM rollout stage."),
                    seed=optional_int(raw.get("seed")),
                    planned_evals=planned,
                    actual_evals=actual,
                    max_workers=optional_int(raw.get("max_workers")),
                    started_at=raw.get("started_at"),
                    returncode=optional_int(raw.get("returncode")),
                    command=[str(part) for part in raw.get("command", [])],
                    output_dir=raw.get("output_dir"),
                    caveats=caveats,
                )
            )
        order = {"smoke": 0, "trend_a": 1, "trend_b": 2, "trend_c": 3, "trend_d": 4}
        return sorted(stages, key=lambda item: order.get(item.label, 99))

    def _node_details(
        self,
        lineage: dict[str, LineageGraph],
        best_node: dict[str, Any],
    ) -> dict[str, NodeDetail]:
        details = {}
        children: dict[tuple[str, int], list[int]] = defaultdict(list)
        for run_id, graph in lineage.items():
            for edge in graph.edges:
                children[(run_id, edge.source)].append(edge.target)
        for run_id, graph in lineage.items():
            for node in graph.nodes:
                key = f"{run_id}:{node.commit_id}"
                diff = self._diff_summary(run_id, node.commit_id)
                details[key] = NodeDetail(
                    run_id=run_id,
                    stage_label=graph.stage_label,
                    commit_id=node.commit_id,
                    node_id=node.id,
                    parent_id=node.parent_id,
                    children=children[(run_id, node.id)],
                    mean_utility=node.mean_utility,
                    num_evals=node.num_evals,
                    low_confidence=node.low_confidence,
                    selected_best=node.selected_best,
                    robust_candidate=node.robust_candidate,
                    artifact_paths=self._artifact_paths(run_id, node.commit_id),
                    diff=diff,
                )
        return details

    def _artifact_paths(self, run_id: str, commit_id: str) -> dict[str, str]:
        paths = {}
        for root in self._candidate_run_roots(run_id):
            node_dir = root / commit_id
            for name in ["metadata.json", "self_evo.md", "self_improve.log", "model_patch.diff"]:
                path = node_dir / name
                if path.exists():
                    paths[name] = str(path)
        return paths

    def _diff_summary(self, run_id: str, commit_id: str) -> DiffSummary:
        for root in self._candidate_run_roots(run_id):
            diff_path = root / commit_id / "model_patch.diff"
            if diff_path.exists():
                raw = diff_path.read_text(errors="replace")
                files = [
                    line.removeprefix("diff --git ").split(" ")[0].removeprefix("a/")
                    for line in raw.splitlines()
                    if line.startswith("diff --git ")
                ]
                additions = sum(1 for line in raw.splitlines() if line.startswith("+") and not line.startswith("+++"))
                deletions = sum(1 for line in raw.splitlines() if line.startswith("-") and not line.startswith("---"))
                source = "archive" if self.archive_dir in diff_path.parents else "local_output"
                return DiffSummary(
                    available=True,
                    source=source,
                    path=str(diff_path),
                    files_changed=files,
                    additions=additions,
                    deletions=deletions,
                    raw=raw,
                )
        return DiffSummary(available=False)

    def _candidate_run_roots(self, run_id: str) -> list[Path]:
        roots = [self.archive_dir / "runs" / run_id]
        if self.output_root:
            suffix = run_id.replace("hgm_nvidia_rollout_20260430T221349Z_", "")
            roots.append(self.output_root / f"hgm_nvidia_rollout_20260430T221349Z_{suffix}")
        return roots

    def _failures(self) -> list[FailureEvent]:
        events = []
        patterns = [
            ("timeout", "Script failed with exit code 124", "warning"),
            ("json_decode", "JSONDecodeError", "error"),
            ("archive", "size mismatch", "warning"),
            ("empty_patch", "empty patches", "warning"),
        ]
        for log_path in sorted((self.archive_dir / "control").glob("stage_*.log")):
            stage_label = log_path.stem.replace("stage_", "")
            for line_number, line in enumerate(log_path.read_text(errors="replace").splitlines(), start=1):
                for category, needle, severity in patterns:
                    if needle in line:
                        events.append(
                            FailureEvent(
                                stage_label=stage_label,
                                category=category,
                                message=line.strip()[:500],
                                path=str(log_path),
                                line_number=line_number,
                                severity=severity,  # type: ignore[arg-type]
                            )
                        )
        troubleshooting = self.archive_dir / "control" / "TROUBLESHOOTING.md"
        if troubleshooting.exists():
            for line_number, line in enumerate(troubleshooting.read_text(errors="replace").splitlines(), start=1):
                if line.startswith("## "):
                    events.append(
                        FailureEvent(
                            category="troubleshooting",
                            message=line.removeprefix("## ").strip(),
                            path=str(troubleshooting),
                            line_number=line_number,
                            severity="info",
                        )
                    )
        return events[:1000]

