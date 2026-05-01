import json
import sys
import threading
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "swe_bench" / "SWE-bench"))


def wait_for(predicate, timeout=2.0):
    deadline = time.time() + timeout
    while time.time() < deadline:
        if predicate():
            return
        time.sleep(0.01)
    raise AssertionError("condition was not met before timeout")


class RecordingLogger:
    def __init__(self):
        self.warnings = []
        self.infos = []

    def warning(self, message):
        self.warnings.append(message)

    def info(self, message):
        self.infos.append(message)


def test_worker_control_file_parsing_and_fallbacks(tmp_path):
    from utils.worker_control import WorkerControl

    logger = RecordingLogger()
    control = WorkerControl(tmp_path, initial_max_workers=4, logger=logger)

    assert control.control_file == tmp_path / "control" / "workers.json"
    assert json.loads(control.control_file.read_text()) == {"max_workers": 4}
    assert control.current_max_workers() == 4

    control.control_file.write_text('{"max_workers": 7}\n')
    assert control.current_max_workers() == 7

    control.control_file.write_text("3\n")
    assert control.current_max_workers() == 3

    control.control_file.write_text('{"max_workers": 0}\n')
    assert control.current_max_workers() == 3
    assert logger.warnings

    control.control_file.unlink()
    assert control.current_max_workers() == 3
    assert len(logger.warnings) >= 2


def test_dynamic_scheduler_launches_more_tasks_when_limit_increases():
    from utils.worker_control import run_dynamic_tasks

    limit = {"value": 1}
    started = []
    release = threading.Event()
    lock = threading.Lock()

    def limit_provider():
        return limit["value"]

    def task(item):
        with lock:
            started.append(item)
        release.wait(timeout=2)
        return item

    runner = threading.Thread(
        target=lambda: run_dynamic_tasks(range(3), task, limit_provider, poll_interval=0.01)
    )
    runner.start()

    wait_for(lambda: len(started) == 1)
    limit["value"] = 3
    wait_for(lambda: len(started) == 3)
    release.set()
    runner.join(timeout=2)

    assert not runner.is_alive()
    assert sorted(started) == [0, 1, 2]


def test_dynamic_scheduler_throttles_new_starts_when_limit_decreases():
    from utils.worker_control import run_dynamic_tasks

    limit = {"value": 3}
    started = []
    releases = {item: threading.Event() for item in range(5)}
    lock = threading.Lock()

    def limit_provider():
        return limit["value"]

    def task(item):
        with lock:
            started.append(item)
        releases[item].wait(timeout=2)
        return item

    runner = threading.Thread(
        target=lambda: run_dynamic_tasks(range(5), task, limit_provider, poll_interval=0.01)
    )
    runner.start()

    wait_for(lambda: len(started) == 3)
    limit["value"] = 1
    releases[0].set()
    time.sleep(0.05)
    assert len(started) == 3

    releases[1].set()
    time.sleep(0.05)
    assert len(started) == 3

    releases[2].set()
    wait_for(lambda: len(started) == 4)
    releases[3].set()
    wait_for(lambda: len(started) == 5)
    releases[4].set()
    runner.join(timeout=2)

    assert not runner.is_alive()
    assert sorted(started) == [0, 1, 2, 3, 4]


def test_initialize_run_uses_latest_worker_limit_for_initial_eval(monkeypatch, tmp_path):
    import hgm
    import hgm_utils

    calls = []
    limit = {"value": 2}
    initial_root = tmp_path / "initial_swe"
    output_dir = tmp_path / "output"

    monkeypatch.chdir(tmp_path)
    monkeypatch.setattr(hgm, "copy_src_files", lambda dest, build_image=False: Path(dest).mkdir(parents=True))

    def fake_init(polyglot, out_dir, tasks, n_task_evals, llm, timeout):
        hgm_utils.nodes = {}
        hgm_utils.init_evaluated_tasks = []
        hgm_utils.output_dir = out_dir
        hgm_utils.total_tasks = list(tasks)
        hgm_utils.n_task_evals = n_task_evals

    def fake_eval_agent(commit_id, tasks=None, max_workers=20, **kwargs):
        calls.append(max_workers)
        agent_dir = initial_root / commit_id
        agent_dir.mkdir(parents=True, exist_ok=True)
        (agent_dir / "metadata.json").write_text(
            json.dumps(
                {
                    "overall_performance": {
                        "total_submitted_instances": len(tasks),
                        "total_resolved_instances": 0,
                        "total_submitted_ids": list(tasks),
                    }
                }
            )
        )
        return [0 for _ in tasks]

    monkeypatch.setattr(hgm_utils, "init", fake_init)
    monkeypatch.setattr(hgm_utils, "eval_agent", fake_eval_agent)

    limit["value"] = 6
    hgm.initialize_run(
        str(output_dir),
        self_improve_llm="model",
        tasks=["task-a", "task-b"],
        initial_agent_name="default_agent",
        max_workers=2,
        worker_limit_provider=lambda: limit["value"],
    )

    assert calls == [6]


def test_eval_agent_passes_worker_limit_provider_to_harness(monkeypatch, tmp_path):
    import hgm_utils

    calls = []
    limit = {"value": 5}
    commit_dir = tmp_path / "child"
    commit_dir.mkdir()
    (commit_dir / "metadata.json").write_text(
        json.dumps(
            {
                "overall_performance": {
                    "accuracy_score": 0,
                    "total_resolved_instances": 0,
                    "total_submitted_instances": 0,
                    "total_submitted_ids": [],
                    "total_unresolved_ids": [],
                    "total_emptypatch_ids": [],
                    "total_resolved_ids": [],
                    "files": [],
                }
            }
        )
    )

    monkeypatch.chdir(tmp_path)
    monkeypatch.setattr(hgm_utils, "output_dir", str(tmp_path))
    monkeypatch.setattr(hgm_utils, "polyglot", True)
    monkeypatch.setattr(hgm_utils, "n_task_evals", 0)
    monkeypatch.setattr(hgm_utils, "get_model_patch_paths", lambda *args: [])
    monkeypatch.setattr(hgm_utils, "get_all_performance", lambda *args, **kwargs: (None, {"total_resolved_ids": ["task-a"]}))
    monkeypatch.setattr(hgm_utils, "get_acc_on_tasks", lambda tasks, path: [1 for _ in tasks])

    def fake_polyglot_harness(**kwargs):
        calls.append(kwargs)

    monkeypatch.setattr(hgm_utils, "polyglot_harness", fake_polyglot_harness)

    hgm_utils.eval_agent(
        "child",
        tasks=["task-a", "task-b"],
        max_workers=2,
        worker_limit_provider=lambda: limit["value"],
    )

    assert calls[0]["max_workers"] == 2
    assert calls[0]["worker_limit_provider"]() == 5


def test_swe_harness_entry_scheduling_responds_to_worker_limit(monkeypatch, tmp_path):
    import swe_bench.harness as swe_harness

    entries = [{"instance_id": f"task-{idx}"} for idx in range(4)]
    limit = {"value": 1}
    started = []
    release = threading.Event()
    lock = threading.Lock()

    monkeypatch.setattr(swe_harness, "load_dataset", lambda name: {"test": entries})
    monkeypatch.setattr(swe_harness.docker, "from_env", lambda: object())
    monkeypatch.setattr(swe_harness, "build_env_images", lambda *args, **kwargs: None)

    def fake_process_entry(entry, *args, **kwargs):
        with lock:
            started.append(entry["instance_id"])
        release.wait(timeout=2)
        return {"success": True, "instance_id": entry["instance_id"]}

    monkeypatch.setattr(swe_harness, "process_entry", fake_process_entry)

    runner = threading.Thread(
        target=lambda: swe_harness.harness(
            test_task_list=[entry["instance_id"] for entry in entries],
            max_workers=1,
            model_name_or_path="model",
            model_patch_paths=[],
            pred_dname=tmp_path / "predictions",
            worker_limit_provider=lambda: limit["value"],
        )
    )
    runner.start()

    wait_for(lambda: len(started) == 1)
    limit["value"] = 3
    wait_for(lambda: len(started) == 3)
    release.set()
    runner.join(timeout=2)

    assert not runner.is_alive()


def test_polyglot_harness_entry_scheduling_responds_to_worker_limit(monkeypatch, tmp_path):
    import polyglot.harness as polyglot_harness

    entries = [{"instance_id": f"task-{idx}"} for idx in range(5)]
    dataset_path = tmp_path / "dataset.json"
    dataset_path.write_text(json.dumps(entries))
    limit = {"value": 3}
    started = []
    releases = {entry["instance_id"]: threading.Event() for entry in entries}
    lock = threading.Lock()

    monkeypatch.setattr(polyglot_harness.docker, "from_env", lambda: object())
    monkeypatch.setattr(polyglot_harness, "build_env_images", lambda *args, **kwargs: None)

    def fake_process_entry(entry, *args, **kwargs):
        with lock:
            started.append(entry["instance_id"])
        releases[entry["instance_id"]].wait(timeout=2)
        return {"success": True, "instance_id": entry["instance_id"], "eval_result": "resolved"}

    monkeypatch.setattr(polyglot_harness, "process_entry", fake_process_entry)

    runner = threading.Thread(
        target=lambda: polyglot_harness.harness(
            dataset_path=str(dataset_path),
            test_task_list=[entry["instance_id"] for entry in entries],
            max_workers=3,
            model_name_or_path="model",
            model_patch_paths=[],
            pred_dname=tmp_path / "predictions",
            output_dir=tmp_path,
            worker_limit_provider=lambda: limit["value"],
        )
    )
    runner.start()

    wait_for(lambda: len(started) == 3)
    limit["value"] = 1
    releases["task-0"].set()
    time.sleep(0.05)
    assert len(started) == 3

    releases["task-1"].set()
    time.sleep(0.05)
    assert len(started) == 3

    releases["task-2"].set()
    wait_for(lambda: len(started) == 4)
    for task_id in list(releases):
        releases[task_id].set()
    runner.join(timeout=2)

    assert not runner.is_alive()
