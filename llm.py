# This file is adapted from https://github.com/jennyzzt/dgm.

# Code adapted from https://github.com/SakanaAI/AI-Scientist/blob/main/ai_scientist/llm.py.
import json
import os
import re
import urllib.error
import urllib.request

try:
    import openai
except ModuleNotFoundError:
    class _OpenAIFallback:
        class RateLimitError(Exception):
            pass

        class APITimeoutError(Exception):
            pass

        class OpenAI:
            def __init__(self, *args, **kwargs):
                self.args = args
                self.kwargs = kwargs

    openai = _OpenAIFallback()

try:
    import backoff
except ModuleNotFoundError:
    class _BackoffFallback:
        @staticmethod
        def expo(*args, **kwargs):
            return None

        @staticmethod
        def on_exception(*args, **kwargs):
            def decorator(func):
                return func

            return decorator

    backoff = _BackoffFallback()

MAX_OUTPUT_TOKENS = 4096
NVIDIA_INFERENCE_BASE_URL = "https://inference-api.nvidia.com/v1"
NVIDIA_MODELS_URL = f"{NVIDIA_INFERENCE_BASE_URL}/models"
GPT55_MODEL_ID = "openai/openai/gpt-5.5"
NEMOTRON3_SUPER_MODEL_ID = "nvidia/nvidia/nemotron-3-super-v3"

AVAILABLE_LLMS = ["gpt-5.5", "nemotron-3-super"]
MODEL_ALIASES = {
    "gpt-5.5": GPT55_MODEL_ID,
    GPT55_MODEL_ID: GPT55_MODEL_ID,
    "nemotron-3-super": NEMOTRON3_SUPER_MODEL_ID,
    NEMOTRON3_SUPER_MODEL_ID: NEMOTRON3_SUPER_MODEL_ID,
}

_DISCOVERED_MODELS = None


def find_nvidia_api_key(environ=None):
    environ = os.environ if environ is None else environ
    explicit_key = environ.get("NVIDIA_API_KEY")
    if explicit_key and explicit_key.startswith("sk-"):
        return explicit_key

    for name in sorted(environ):
        value = environ.get(name, "")
        if isinstance(value, str) and value.startswith("sk-"):
            return value

    raise RuntimeError(
        "NVIDIA inference requires NVIDIA_API_KEY or another environment "
        "variable whose value starts with 'sk-'."
    )


def discover_inference_models(api_key=None, force_refresh=False):
    global _DISCOVERED_MODELS
    if _DISCOVERED_MODELS is not None and not force_refresh:
        return _DISCOVERED_MODELS

    api_key = api_key or find_nvidia_api_key()
    request = urllib.request.Request(
        NVIDIA_MODELS_URL,
        headers={"Authorization": f"Bearer {api_key}"},
        method="GET",
    )
    try:
        with urllib.request.urlopen(request, timeout=20) as response:
            payload = json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        if exc.code == 401:
            raise RuntimeError(
                "NVIDIA inference model discovery returned 401. The API key "
                "may be valid but missing access to this endpoint or model set."
            ) from exc
        raise

    _DISCOVERED_MODELS = sorted(
        model["id"] for model in payload.get("data", []) if "id" in model
    )
    return _DISCOVERED_MODELS


def resolve_model(model: str, api_key=None, validate_discovery=True):
    if model not in MODEL_ALIASES:
        supported = ", ".join(AVAILABLE_LLMS)
        raise ValueError(f"Unsupported model '{model}'. Supported models: {supported}")

    resolved_model = MODEL_ALIASES[model]
    if validate_discovery and resolved_model == NEMOTRON3_SUPER_MODEL_ID:
        discovered = discover_inference_models(api_key=api_key)
        if resolved_model not in discovered:
            raise RuntimeError(
                f"{NEMOTRON3_SUPER_MODEL_ID} was not found on "
                f"{NVIDIA_MODELS_URL}. Run model discovery to inspect available "
                "models for the current key."
            )
    return resolved_model


def create_client(model: str):
    api_key = find_nvidia_api_key()
    resolved_model = resolve_model(model, api_key=api_key)
    print(f"Using NVIDIA inference API with model {resolved_model}.")
    return (
        openai.OpenAI(base_url=NVIDIA_INFERENCE_BASE_URL, api_key=api_key),
        resolved_model,
    )


@backoff.on_exception(
    backoff.expo,
    (
        openai.RateLimitError,
        openai.APITimeoutError,
    ),
    max_time=120,
)
def get_json_response_from_llm(
    msg,
    client,
    model,
    system_message,
):
    new_msg_history = [{"role": "user", "content": msg}]
    request_kwargs = {
        "model": model,
        "messages": [
            {"role": "system", "content": system_message},
            *new_msg_history,
        ],
    }
    try:
        response = client.chat.completions.create(
            **request_kwargs,
            response_format={
                "type": "json_object",
            },
        )
    except Exception as exc:
        if "response_format" not in str(exc) and "Extra inputs" not in str(exc):
            raise
        response = client.chat.completions.create(**request_kwargs)
    content = response.choices[0].message.content
    try:
        content_json = json.loads(content)
    except json.JSONDecodeError:
        content_json = extract_json_between_markers(content)
        if content_json is None:
            raise
    new_msg_history = new_msg_history + [{"role": "assistant", "content": content}]

    return content_json, new_msg_history


def get_response_from_llm(
    msg,
    client,
    model,
    system_message,
    print_debug=False,
    msg_history=None,
    temperature=0.7,
):
    if msg_history is None:
        msg_history = []

    new_msg_history = msg_history + [{"role": "user", "content": msg}]
    request_kwargs = {
        "model": model,
        "messages": [
            {"role": "system", "content": system_message},
            *new_msg_history,
        ],
        "temperature": temperature,
        "max_tokens": MAX_OUTPUT_TOKENS,
    }
    try:
        response = client.chat.completions.create(**request_kwargs)
    except Exception as exc:
        if "temperature" not in str(exc) and "unsupported_value" not in str(exc):
            raise
        request_kwargs.pop("temperature", None)
        response = client.chat.completions.create(**request_kwargs)
    content = response.choices[0].message.content
    new_msg_history = new_msg_history + [{"role": "assistant", "content": content}]
    if print_debug:
        print()
        print("*" * 20 + " LLM START " + "*" * 20)
        print(f'User: {new_msg_history[-2]["content"]}')
        print(f'Assistant: {new_msg_history[-1]["content"]}')
        print("*" * 21 + " LLM END " + "*" * 21)
        print()
    return content, new_msg_history


def extract_json_between_markers(llm_output):
    inside_json_block = False
    json_lines = []

    # Split the output into lines and iterate
    for line in llm_output.split("\n"):
        striped_line = line.strip()

        # Check for start of JSON code block
        if striped_line.startswith("```json"):
            inside_json_block = True
            continue

        # Check for end of code block
        if inside_json_block and striped_line.startswith("```"):
            # We've reached the closing triple backticks.
            inside_json_block = False
            break

        # If we're inside the JSON block, collect the lines
        if inside_json_block:
            json_lines.append(line)

    # If we never found a JSON code block, fallback to any JSON-like content
    if not json_lines:
        # Fallback: Try a regex that finds any JSON-like object in the text
        fallback_pattern = r"\{.*?\}"
        matches = re.findall(fallback_pattern, llm_output, re.DOTALL)
        for candidate in matches:
            candidate = candidate.strip()
            if candidate:
                try:
                    return json.loads(candidate)
                except json.JSONDecodeError:
                    # Attempt to clean control characters and re-try
                    candidate_clean = re.sub(r"[\x00-\x1F\x7F]", "", candidate)
                    try:
                        return json.loads(candidate_clean)
                    except json.JSONDecodeError:
                        continue
        return None

    # Join all lines in the JSON block into a single string
    json_string = "\n".join(json_lines).strip()

    # Try to parse the collected JSON lines
    try:
        return json.loads(json_string)
    except json.JSONDecodeError:
        # Attempt to remove invalid control characters and re-parse
        json_string_clean = re.sub(r"[\x00-\x1F\x7F]", "", json_string)
        try:
            return json.loads(json_string_clean)
        except json.JSONDecodeError:
            return None
