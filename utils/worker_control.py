import json
import queue
import threading
import time
from collections import deque
from pathlib import Path


def _is_positive_int(value):
    return isinstance(value, int) and not isinstance(value, bool) and value > 0


def parse_worker_limit_text(text):
    stripped = text.strip()
    if not stripped:
        raise ValueError("worker control file is empty")

    try:
        payload = json.loads(stripped)
    except json.JSONDecodeError:
        payload = int(stripped)

    if isinstance(payload, dict):
        value = payload.get("max_workers")
    else:
        value = payload

    if not _is_positive_int(value):
        raise ValueError("max_workers must be a positive integer")
    return value


class WorkerControl:
    def __init__(self, output_dir, initial_max_workers, logger=None):
        if not _is_positive_int(initial_max_workers):
            raise ValueError("initial_max_workers must be a positive integer")
        self.output_dir = Path(output_dir)
        self.control_file = self.output_dir / "control" / "workers.json"
        self._logger = logger
        self._last_valid = initial_max_workers
        self.control_file.parent.mkdir(parents=True, exist_ok=True)
        if not self.control_file.exists():
            default = json.dumps({"max_workers": initial_max_workers}) + "\n"
            self.control_file.write_text(default)

    def _warning(self, message):
        if self._logger is not None and hasattr(self._logger, "warning"):
            self._logger.warning(message)
        else:
            print(f"Warning: {message}")

    def current_max_workers(self):
        try:
            text = self.control_file.read_text()
        except FileNotFoundError:
            self._warning(
                f"Worker control file missing at {self.control_file}; "
                f"keeping previous max_workers={self._last_valid}."
            )
            return self._last_valid
        except OSError as exc:
            self._warning(
                f"Could not read worker control file {self.control_file}: {exc}; "
                f"keeping previous max_workers={self._last_valid}."
            )
            return self._last_valid

        try:
            value = parse_worker_limit_text(text)
        except (TypeError, ValueError) as exc:
            self._warning(
                f"Invalid worker control value in {self.control_file}: {exc}; "
                f"keeping previous max_workers={self._last_valid}."
            )
            return self._last_valid

        self._last_valid = value
        return value

    def __call__(self):
        return self.current_max_workers()


def current_worker_limit(default_max_workers, worker_limit_provider=None):
    if worker_limit_provider is None:
        value = default_max_workers
    else:
        value = worker_limit_provider()
    if not _is_positive_int(value):
        raise ValueError("worker limit must be a positive integer")
    return value


def run_dynamic_tasks(
    items,
    task_fn,
    worker_limit_provider,
    poll_interval=0.25,
    on_result=None,
):
    pending = deque(enumerate(items))
    active = {}
    completions = queue.Queue()
    results = []
    first_error = None

    def run_one(index, item):
        try:
            completions.put((index, True, task_fn(item), None))
        except BaseException as exc:
            completions.put((index, False, None, exc))

    while pending or active:
        if first_error is None:
            limit = current_worker_limit(1, worker_limit_provider)
            while pending and len(active) < limit:
                index, item = pending.popleft()
                thread = threading.Thread(target=run_one, args=(index, item))
                active[index] = thread
                thread.start()

        if not active:
            if first_error is not None:
                break
            time.sleep(poll_interval)
            continue

        try:
            index, ok, result, error = completions.get(timeout=poll_interval)
        except queue.Empty:
            continue

        thread = active.pop(index)
        thread.join()
        if ok:
            results.append(result)
            if on_result is not None:
                on_result(result)
        elif first_error is None:
            first_error = error
            pending.clear()

    if first_error is not None:
        raise first_error
    return results
