import ast
from pathlib import Path


ROOT = Path(__file__).resolve().parents[1]


def _function_source(path, name):
    tree = ast.parse((ROOT / path).read_text())
    for node in tree.body:
        if isinstance(node, ast.FunctionDef) and node.name == name:
            return ast.get_source_segment((ROOT / path).read_text(), node)
    raise AssertionError(f"{name} not found in {path}")


def test_child_process_env_helpers_only_forward_nvidia_api_key():
    for path in ["hgm_utils.py", "swe_bench/harness.py", "polyglot/harness.py"]:
        source = _function_source(path, "nvidia_inference_env_vars")
        assert 'os.environ.get("NVIDIA_API_KEY", "")' in source
        assert ".items()" not in source
        assert 'startswith("sk-")' not in source
