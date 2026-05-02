import json

from hgm_workbench.indexer import ArchiveIndexer
from hgm_workbench.registry import RegistryStore
from test_indexer import write_minimal_archive


def test_registry_loads_runs_json(tmp_path):
    registry_path = tmp_path / "webui_data" / "runs.json"
    registry_path.parent.mkdir()
    registry_path.write_text(
        json.dumps(
            {
                "schema_version": 1,
                "runs": [
                    {
                        "id": "run_test",
                        "codename": "blue-anvil",
                        "display_name": "Trend Run B",
                        "group": "initial test with nemotron",
                        "job_type": "hgm_rollout",
                        "status": "completed",
                        "tags": ["hgm"],
                        "notes": "fixture",
                        "archive_dir": "/tmp/archive",
                        "archive_run_id": "rollout_trend_a",
                        "output_dir": None,
                        "created_at": "2026-05-01T00:00:00Z",
                        "config": {
                            "self_improve_llm": "gpt-5.5",
                            "diagnose_llm": "gpt-5.5",
                            "downstream_llm": "nemotron-3-super",
                            "task_subset": "swe-verified-60",
                            "alpha": 0.6,
                            "beta": 1.0,
                            "cool_down": False,
                            "seed": 43,
                            "planned_evals": 250,
                            "max_workers": 12,
                        },
                    }
                ],
                "views": [],
            }
        )
    )

    registry = RegistryStore(registry_path).load()

    assert registry.runs[0].codename == "blue-anvil"
    assert registry.runs[0].group == "initial test with nemotron"
    assert registry.runs[0].config.seed == 43


def test_registry_seeds_initial_nemotron_group_when_missing(tmp_path):
    archive = write_minimal_archive(tmp_path)
    index = ArchiveIndexer(archive).build()
    registry_path = tmp_path / "webui_data" / "runs.json"

    registry = RegistryStore(registry_path).load_or_seed(archive, index)

    assert registry_path.exists()
    assert registry.runs[0].group == "initial test with nemotron"
    assert registry.runs[0].archive_run_id == "rollout_trend_a"
    assert registry.views[0].id == "view_initial_test_with_nemotron"
