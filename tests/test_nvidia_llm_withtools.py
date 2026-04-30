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


def test_chat_with_agent_stops_on_completion_echo(monkeypatch):
    tool_calls = []

    def fake_response(*args, **kwargs):
        function = SimpleNamespace(
            name="bash",
            arguments='{"command": "echo \\"Task completed successfully.\\""}',
        )
        message = SimpleNamespace(
            role="assistant",
            content=None,
            tool_calls=[SimpleNamespace(id="call_1", function=function)],
        )
        return SimpleNamespace(choices=[SimpleNamespace(message=message)])

    monkeypatch.setattr(
        llm_withtools,
        "create_client",
        lambda model: (SimpleNamespace(), "nvidia/nvidia/nemotron-3-super-v3"),
    )
    monkeypatch.setattr(
        llm_withtools,
        "load_all_tools",
        lambda logging: [
            {
                "info": {
                    "name": "bash",
                    "description": "Run bash",
                    "input_schema": {
                        "type": "object",
                        "properties": {"command": {"type": "string"}},
                    },
                },
                "function": lambda **kwargs: tool_calls.append(kwargs),
            }
        ],
    )
    monkeypatch.setattr(llm_withtools, "get_response_withtools", fake_response)

    history, n_calls = llm_withtools.chat_with_agent_open_router(
        "solve task",
        model="nemotron-3-super",
        logging=lambda _: None,
        max_llm_calls=3,
    )

    assert n_calls == 1
    assert tool_calls == []
    assert len(history) == 2
