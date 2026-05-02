from __future__ import annotations

import json
from pathlib import Path

from .models import (
    RegistryDocument,
    RegistryRun,
    RunConfig,
    SavedView,
    SavedViewAggregate,
    SavedViewFilter,
)

INITIAL_GROUP = "initial test with nemotron"
INITIAL_VIEW_ID = "view_initial_test_with_nemotron"

CODENAMES = {
    "smoke": "quick-spark",
    "trend_a": "green-signal",
    "trend_b": "blue-anvil",
    "trend_c": "amber-echo",
    "trend_d": "steady-orbit",
}

DISPLAY_NAMES = {
    "smoke": "Smoke Check",
    "trend_a": "Trend Run A",
    "trend_b": "Trend Run B",
    "trend_c": "Trend Run C",
    "trend_d": "Trend Run D",
}

NOTES = {
    "smoke": "End-to-end validation before material spend.",
    "trend_a": "First independent trend run to look for improvement signal.",
    "trend_b": "Independent 250-eval run and archived selected-node source.",
    "trend_c": "Independent repeat for variance; partial due to JSON metadata issue.",
    "trend_d": "Independent repeat to recover comparison signal after partial trend C.",
}


class RegistryStore:
    def __init__(self, path: Path) -> None:
        self.path = path

    def load(self) -> RegistryDocument:
        data = json.loads(self.path.read_text())
        registry = RegistryDocument.model_validate(data)
        if registry.schema_version != 1:
            raise ValueError(f"Unsupported registry schema version: {registry.schema_version}")
        return registry

    def load_or_seed(self, archive_dir: Path, index) -> RegistryDocument:
        if self.path.exists():
            return self.load()
        registry = self.seed_from_archive(archive_dir, index)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.path.write_text(registry.model_dump_json(indent=2) + "\n")
        return registry

    def seed_from_archive(self, archive_dir: Path, index) -> RegistryDocument:
        runs = []
        for stage in index.stages:
            label = stage.label
            if not stage.run_id:
                continue
            runs.append(
                RegistryRun(
                    id=f"run_hgm_nvidia_20260430_{label}",
                    codename=CODENAMES.get(label, label.replace("_", "-")),
                    display_name=DISPLAY_NAMES.get(label, label),
                    group=INITIAL_GROUP,
                    job_type="hgm_rollout",
                    status="completed" if stage.returncode == 0 else "failed",
                    tags=["hgm", "nvidia", "swe-verified-60", "trend" if label != "smoke" else "smoke"],
                    notes=NOTES.get(label, ""),
                    archive_dir=str(archive_dir),
                    archive_run_id=stage.run_id,
                    output_dir=stage.output_dir,
                    created_at=stage.started_at,
                    config=RunConfig(
                        self_improve_llm="gpt-5.5",
                        diagnose_llm="gpt-5.5",
                        downstream_llm="nemotron-3-super",
                        task_subset="swe-verified-60",
                        alpha=0.6,
                        beta=1.0,
                        cool_down=False,
                        seed=stage.seed,
                        planned_evals=stage.planned_evals,
                        max_workers=stage.max_workers,
                    ),
                )
            )
        return RegistryDocument(
            schema_version=1,
            runs=runs,
            views=[
                SavedView(
                    id=INITIAL_VIEW_ID,
                    display_name="Initial Test With Nemotron",
                    filter=SavedViewFilter(group=INITIAL_GROUP),
                    aggregate=SavedViewAggregate(),
                )
            ],
        )
