# NVIDIA Inference Backend Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Route all HGM model calls through NVIDIA inference and allow only GPT-5.5 and Nemotron 3 Super.

**Architecture:** `llm.py` owns NVIDIA credential discovery, model alias resolution, discovery, and OpenAI SDK client creation. `llm_withtools.py` uses one Chat Completions path for both supported models. Harnesses pass NVIDIA credentials into containers, and config/docs expose only the two allowed aliases.

**Tech Stack:** Python 3.10, OpenAI Python SDK, urllib, pytest, Docker harness environment dictionaries.

---

## File Structure

- Modify `llm.py`: NVIDIA-only resolver, discovery, client creation, plain/JSON chat completions.
- Modify `llm_withtools.py`: unified OpenAI-compatible Chat Completions tool loop.
- Modify `config.py`, `config.yaml`, `README.md`: defaults and setup docs.
- Modify `hgm_utils.py`, `swe_bench/harness.py`, `polyglot/harness.py`: pass NVIDIA credentials.
- Mirror runtime changes in `best_agent/llm.py` and `best_agent/llm_withtools.py`.
- Add `tests/test_nvidia_llm.py`: resolver and credential unit tests.
- Add `tests/test_nvidia_llm_withtools.py`: tool-format and routing unit tests.

### Task 1: NVIDIA Resolver Tests And Implementation

**Files:**
- Create: `tests/test_nvidia_llm.py`
- Modify: `llm.py`

- [ ] **Step 1: Write failing resolver tests**

```python
import os

import pytest

import llm


def test_find_nvidia_api_key_prefers_explicit_name(monkeypatch):
    monkeypatch.setenv("OTHER_KEY", "sk-other")
    monkeypatch.setenv("NVIDIA_API_KEY", "sk-nvidia")
    assert llm.find_nvidia_api_key() == "sk-nvidia"


def test_find_nvidia_api_key_falls_back_to_any_sk_value(monkeypatch):
    monkeypatch.delenv("NVIDIA_API_KEY", raising=False)
    monkeypatch.setenv("Z_KEY", "sk-z")
    monkeypatch.setenv("A_KEY", "sk-a")
    assert llm.find_nvidia_api_key() == "sk-a"


def test_find_nvidia_api_key_errors_when_missing(monkeypatch):
    for key in list(os.environ):
        if os.environ[key].startswith("sk-") or key == "NVIDIA_API_KEY":
            monkeypatch.delenv(key, raising=False)
    with pytest.raises(RuntimeError, match="NVIDIA_API_KEY"):
        llm.find_nvidia_api_key()


def test_resolve_supported_models_without_discovery():
    assert llm.resolve_model("gpt-5.5", validate_discovery=False) == "openai/openai/gpt-5.5"
    assert llm.resolve_model("openai/openai/gpt-5.5", validate_discovery=False) == "openai/openai/gpt-5.5"
    assert llm.resolve_model("nemotron-3-super", validate_discovery=False) == "nvidia/nvidia/nemotron-3-super-v3"


def test_resolve_model_rejects_unsupported_model():
    with pytest.raises(ValueError, match="Unsupported model"):
        llm.resolve_model("gpt-5-mini", validate_discovery=False)
```

- [ ] **Step 2: Run resolver tests to verify RED**

Run: `pytest tests/test_nvidia_llm.py -q`

Expected: FAIL because `find_nvidia_api_key` and `resolve_model` do not exist.

- [ ] **Step 3: Implement resolver**

Add constants and functions in `llm.py`:

```python
NVIDIA_INFERENCE_BASE_URL = "https://inference-api.nvidia.com/v1"
GPT55_MODEL_ID = "openai/openai/gpt-5.5"
NEMOTRON3_SUPER_MODEL_ID = "nvidia/nvidia/nemotron-3-super-v3"
AVAILABLE_LLMS = ["gpt-5.5", "nemotron-3-super"]

MODEL_ALIASES = {
    "gpt-5.5": GPT55_MODEL_ID,
    GPT55_MODEL_ID: GPT55_MODEL_ID,
    "nemotron-3-super": NEMOTRON3_SUPER_MODEL_ID,
    NEMOTRON3_SUPER_MODEL_ID: NEMOTRON3_SUPER_MODEL_ID,
}
```

Implement `find_nvidia_api_key()`, `discover_inference_models()`, `resolve_model()`, and make `create_client()` return `openai.OpenAI(base_url=NVIDIA_INFERENCE_BASE_URL, api_key=api_key), resolved_model`.

- [ ] **Step 4: Run resolver tests to verify GREEN**

Run: `pytest tests/test_nvidia_llm.py -q`

Expected: PASS.

### Task 2: NVIDIA Tool Calling Path

**Files:**
- Create: `tests/test_nvidia_llm_withtools.py`
- Modify: `llm_withtools.py`

- [ ] **Step 1: Write failing tool path tests**

```python
from types import SimpleNamespace

import llm_withtools


def test_convert_tool_info_always_uses_chat_completions_function_schema():
    tool_info = {
        "name": "bash",
        "description": "Run a command",
        "input_schema": {
            "type": "object",
            "properties": {"command": {"type": "string"}},
            "required": ["command"],
        },
    }
    converted = llm_withtools.convert_tool_info(tool_info, model="gpt-5.5")
    assert converted["type"] == "function"
    assert converted["function"]["name"] == "bash"
    assert converted["function"]["parameters"]["required"] == ["command"]


def test_get_response_withtools_uses_chat_completions_not_responses():
    calls = []

    class Responses:
        def create(self, **kwargs):
            raise AssertionError("responses API must not be used")

    class ChatCompletions:
        def create(self, **kwargs):
            calls.append(kwargs)
            return "ok"

    client = SimpleNamespace(
        responses=Responses(),
        chat=SimpleNamespace(completions=ChatCompletions()),
    )

    result = llm_withtools.get_response_withtools(
        client=client,
        model="openai/openai/gpt-5.5",
        messages=[{"role": "user", "content": "hi"}],
        tools=[],
        tool_choice="auto",
        logging=lambda _: None,
    )

    assert result == "ok"
    assert calls[0]["model"] == "openai/openai/gpt-5.5"
    assert calls[0]["messages"][0]["role"] == "system"
```

- [ ] **Step 2: Run tool tests to verify RED**

Run: `pytest tests/test_nvidia_llm_withtools.py -q`

Expected: FAIL because current code routes `gpt` models through Responses-style APIs and schema.

- [ ] **Step 3: Implement unified Chat Completions tool loop**

Update `llm_withtools.py` so `get_response_withtools()`, `check_for_tool_use()`, `convert_tool_info()`, `chat_with_agent()`, and `convert_msg_history()` always use OpenAI-compatible Chat Completions structures.

- [ ] **Step 4: Run tool tests to verify GREEN**

Run: `pytest tests/test_nvidia_llm_withtools.py -q`

Expected: PASS.

### Task 3: Config, Harnesses, Docs, And Mirror Copy

**Files:**
- Modify: `config.py`, `config.yaml`, `README.md`
- Modify: `hgm_utils.py`, `swe_bench/harness.py`, `polyglot/harness.py`
- Modify: `best_agent/llm.py`, `best_agent/llm_withtools.py`

- [ ] **Step 1: Update config defaults**

Set self-improve and diagnosis to `gpt-5.5`, downstream to `nemotron-3-super`.

- [ ] **Step 2: Update harness environment dictionaries**

Add `NVIDIA_API_KEY` and preserve any host env var whose value starts with `sk-` so containers can authenticate.

- [ ] **Step 3: Update README**

Replace OpenAI-only setup with `NVIDIA_API_KEY` setup and list the two supported aliases.

- [ ] **Step 4: Mirror runtime modules**

Copy the implemented root `llm.py` and `llm_withtools.py` behavior into `best_agent/llm.py` and `best_agent/llm_withtools.py`.

### Task 4: Verification

**Files:**
- Test all touched runtime files.

- [ ] **Step 1: Run focused tests**

Run: `pytest tests/test_nvidia_llm.py tests/test_nvidia_llm_withtools.py -q`

Expected: PASS.

- [ ] **Step 2: Run existing tests**

Run: `pytest tests -q`

Expected: PASS.

- [ ] **Step 3: Run syntax checks**

Run: `python -m py_compile llm.py llm_withtools.py best_agent/llm.py best_agent/llm_withtools.py hgm_utils.py swe_bench/harness.py polyglot/harness.py config.py`

Expected: exit 0.
