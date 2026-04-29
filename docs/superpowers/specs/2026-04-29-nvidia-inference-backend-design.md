# NVIDIA Inference Backend Design

## Goal

Rework HGM so every model call goes through NVIDIA's inference API and the project only supports two model choices:

- `gpt-5.5`, resolving to `openai/openai/gpt-5.5`
- `nemotron-3-super`, resolving to `nvidia/nvidia/nemotron-3-super-v3`

Existing OpenAI, OpenRouter, Anthropic, and local vLLM backend selection will be removed from normal runtime paths. The project will fail early with a clear error when a config or CLI argument names any unsupported model.

## Architecture

`llm.py` remains the provider boundary. It will expose a small NVIDIA-only resolver that:

1. Finds an API key from `NVIDIA_API_KEY` or, if absent, the first usable environment variable whose value starts with `sk-`.
2. Resolves friendly aliases and exact model IDs.
3. Creates an `openai.OpenAI` client with `base_url="https://inference-api.nvidia.com/v1"`.
4. Returns the client and resolved model ID.

The resolver allow-list is intentionally narrow. `gpt-5.5` and `openai/openai/gpt-5.5` resolve to `openai/openai/gpt-5.5`. `nemotron-3-super` and `nvidia/nvidia/nemotron-3-super-v3` resolve to `nvidia/nvidia/nemotron-3-super-v3`. Discovery is used to validate that the Nemotron ID is available to the current key and to produce a useful error if it is missing. No `integrate.api.nvidia.com` endpoint is used in this project path.

## Runtime Calls

`llm_withtools.py` will stop branching between OpenAI Responses API and OpenRouter-style Chat Completions based on model-name substrings. NVIDIA's inference API is OpenAI-compatible, so tool-using agent calls will use Chat Completions with conservative payloads:

- `messages` with system/user/assistant/tool roles
- `tools` in OpenAI-compatible function-call format
- `tool_choice="auto"`
- `parallel_tool_calls=False`

Plain responses in `llm.py` will also use Chat Completions so both supported models follow one path. JSON-response calls will request JSON output and retain fallback parsing for models that do not honor `response_format`.

## Configuration

Default model settings become:

- `self_improve_llm: "gpt-5.5"`
- `diagnose_llm: "gpt-5.5"`
- `downstream_llm: "nemotron-3-super"`

`AVAILABLE_LLMS`, CLI help, and README setup instructions will list only these aliases and mention `NVIDIA_API_KEY`. Docker-based SWE-bench, Polyglot, and self-improvement harnesses will pass `NVIDIA_API_KEY` and any discovered `sk-` candidate environment variables into containers so child processes can authenticate without relying on OpenAI/OpenRouter variables.

## Model Discovery

Model discovery is a diagnostic and availability check, not a broad router. On startup or first Nemotron alias resolution, the code will query:

```text
GET https://inference-api.nvidia.com/v1/models
```

The result will be cached in-process. If discovery fails when resolving `nemotron-3-super`, the error will explain that `nvidia/nvidia/nemotron-3-super-v3` could not be found on the inference API and include the command users can run to inspect available models. If discovery finds preview, long-context, or eval Nemotron variants, the resolver still uses `nvidia/nvidia/nemotron-3-super-v3` unless the user explicitly supplies another allowed exact ID in a future change.

## Error Handling

Missing credentials will raise an actionable error that says to set `NVIDIA_API_KEY` or another `sk-` environment variable. Unsupported model names will list the two allowed aliases. HTTP 401 will be reported as likely key scope or ACL, not automatically as a bad key. Context length errors will keep the existing HGM log patterns.

## Testing

Unit tests will cover:

- API key discovery from `NVIDIA_API_KEY` and generic `sk-` environment variables.
- Alias resolution for `gpt-5.5`, `openai/openai/gpt-5.5`, and Nemotron 3 Super discovery results.
- Early rejection of unsupported model names.
- Client construction with the inference API base URL.
- Tool schema conversion and message-history conversion for the unified Chat Completions path.

Automated tests must mock network calls. A manual canary command can be documented for users with NVIDIA credentials, but CI must not require live NVIDIA access.
