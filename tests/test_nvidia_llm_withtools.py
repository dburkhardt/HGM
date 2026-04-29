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
