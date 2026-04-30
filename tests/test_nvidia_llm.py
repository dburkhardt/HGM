import os
from types import SimpleNamespace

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
    assert (
        llm.resolve_model("gpt-5.5", validate_discovery=False)
        == "openai/openai/gpt-5.5"
    )
    assert (
        llm.resolve_model("openai/openai/gpt-5.5", validate_discovery=False)
        == "openai/openai/gpt-5.5"
    )
    assert (
        llm.resolve_model("nemotron-3-super", validate_discovery=False)
        == "nvidia/nvidia/nemotron-3-super-v3"
    )


def test_resolve_model_rejects_unsupported_model():
    with pytest.raises(ValueError, match="Unsupported model"):
        llm.resolve_model("gpt-5-mini", validate_discovery=False)


def test_create_client_uses_nvidia_inference_base_url(monkeypatch):
    class FakeOpenAI:
        def __init__(self, **kwargs):
            self.kwargs = kwargs

    monkeypatch.setattr(llm.openai, "OpenAI", FakeOpenAI)
    monkeypatch.setenv("NVIDIA_API_KEY", "sk-nvidia")

    client, model = llm.create_client("gpt-5.5")

    assert model == "openai/openai/gpt-5.5"
    assert client.kwargs["base_url"] == "https://inference-api.nvidia.com/v1"
    assert client.kwargs["api_key"] == "sk-nvidia"


def test_get_json_response_retries_without_response_format():
    calls = []

    class ChatCompletions:
        def create(self, **kwargs):
            calls.append(kwargs)
            if "response_format" in kwargs:
                raise ValueError("Extra inputs are not permitted: response_format")
            message = SimpleNamespace(content='```json\n{"ok": true}\n```')
            return SimpleNamespace(choices=[SimpleNamespace(message=message)])

    client = SimpleNamespace(chat=SimpleNamespace(completions=ChatCompletions()))

    content_json, history = llm.get_json_response_from_llm(
        msg="return json",
        client=client,
        model="openai/openai/gpt-5.5",
        system_message="system",
    )

    assert content_json == {"ok": True}
    assert len(calls) == 2
    assert "response_format" not in calls[1]
    assert history[-1]["content"] == '```json\n{"ok": true}\n```'


def test_get_response_retries_without_unsupported_temperature():
    calls = []

    class ChatCompletions:
        def create(self, **kwargs):
            calls.append(kwargs)
            if "temperature" in kwargs:
                raise ValueError("Unsupported value: 'temperature'")
            message = SimpleNamespace(content="ok")
            return SimpleNamespace(choices=[SimpleNamespace(message=message)])

    client = SimpleNamespace(chat=SimpleNamespace(completions=ChatCompletions()))

    content, history = llm.get_response_from_llm(
        msg="hello",
        client=client,
        model="openai/openai/gpt-5.5",
        system_message="system",
    )

    assert content == "ok"
    assert len(calls) == 2
    assert "temperature" not in calls[1]
    assert history[-1]["content"] == "ok"
