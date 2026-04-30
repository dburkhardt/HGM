# NVIDIA Inference Issue Log

This log tracks issues observed while running HGM through `https://inference-api.nvidia.com/v1`, especially model behavior from `nvidia/nvidia/nemotron-3-super-v3`. It is intended to be usable as a report-back artifact for the Nemotron and inference.nvidia.com teams.

Do not add API keys, full environment dumps, private prompts, or proprietary data. Keep entries factual: what happened, how to reproduce, observed impact, and any workaround.

## Current Configuration

- Date started: 2026-04-29 UTC
- Project: HGM smoke reproduction
- Endpoint: `https://inference-api.nvidia.com/v1`
- Chat path: `/chat/completions`
- Meta-agent model: `openai/openai/gpt-5.5`
- Downstream agent model: `nvidia/nvidia/nemotron-3-super-v3`
- Model discovery status: discovery returned both `openai/openai/gpt-5.5` and `nvidia/nvidia/nemotron-3-super-v3`
- Active smoke run output: `output_hgm/gpt55_nemotron3_smoke_retry/`

## Entry Template

```text
### YYYY-MM-DD HH:MM UTC - Short title

- Component: endpoint | model-discovery | GPT-5.5 | Nemotron 3 Super | harness
- Severity: blocker | high | medium | low | observation
- Status: open | mitigated | resolved | needs confirmation
- Repro command or path:
- Expected:
- Actual:
- Impact:
- Workaround:
- Evidence:
- Notes for NVIDIA:
```

## Issues

### 2026-04-29 - GPT-5.5 rejects non-default temperature

- Component: GPT-5.5 on inference endpoint
- Severity: medium
- Status: mitigated in code
- GitHub issue: https://github.com/NVIDIA-dev/dburkhardt-HGM/issues/1
- Repro command or path: any `chat.completions.create(...)` request to `openai/openai/gpt-5.5` with `temperature=0.7`
- Expected: Either accept the parameter, ignore unsupported sampling options, or document/return stable compatibility metadata.
- Actual: Endpoint returned a 400-style error: unsupported `temperature`; only default value `1` is supported.
- Impact: Existing OpenAI-compatible code paths failed until retried without `temperature`.
- Workaround: Added retry logic in `llm.py`, `best_agent/llm.py`, and seeded agent copies to remove `temperature` when the error mentions unsupported temperature.
- Evidence: `tests/test_nvidia_llm.py::test_get_response_retries_without_unsupported_temperature`
- Notes for NVIDIA: This is workable, but OpenAI-compatible clients commonly send explicit temperature values. Model capability metadata or consistent parameter normalization would reduce integration friction.

### 2026-04-29 - Nemotron 3 Super emits completion/status as `bash echo` tool calls

- Component: Nemotron 3 Super model behavior
- Severity: high for agentic tool loops
- Status: mitigated in code; needs confirmation across more tasks
- GitHub issue: https://github.com/NVIDIA-dev/dburkhardt-HGM/issues/2
- Repro command or path: HGM/SWE-bench downstream agent using `nvidia/nvidia/nemotron-3-super-v3` with tool calling enabled
- Expected: When work is complete, the model should finish with final assistant text or a protocol-conformant completion signal, not call a shell tool just to echo status.
- Actual: Nemotron repeatedly emitted tool calls like `bash` with `echo` commands containing completion text. The agent treated these as tool calls and kept the loop alive.
- Impact: Extra endpoint calls, wasted wall-clock time, and possible timeout risk in long-running agent workflows.
- Workaround: Added completion-echo detection in `llm_withtools.py` and `best_agent/llm_withtools.py`; the loop now stops when a `bash echo ...` command clearly says the task is complete.
- Evidence: `tests/test_nvidia_llm_withtools.py::test_chat_with_agent_stops_on_completion_echo`
- Notes for NVIDIA: This looks like a tool-use policy/alignment issue rather than endpoint transport failure. It would help if the model learned to end the assistant turn instead of using a tool for final status.

### 2026-04-29 - Nemotron 3 Super produced an empty patch on one SWE-bench seed attempt

- Component: Nemotron 3 Super model performance
- Severity: medium
- Status: observation; mitigated experimentally by seeding with a later resolved run
- GitHub issue: https://github.com/NVIDIA-dev/dburkhardt-HGM/issues/3
- Repro command or path: initial SWE-bench seed attempt for `django__django-10973`
- Expected: The downstream coding agent should inspect the repository and produce a non-empty patch when the task requires code changes.
- Actual: One attempt submitted an empty patch for `django__django-10973`; a later debug run on the same task produced a resolving patch.
- Impact: HGM needs positive initial utility to expand. Empty-patch submissions make runs brittle and can waste SWE-bench evaluation budget.
- Workaround: Seeded initial metadata with a resolved debug run and later asked the meta-agent to improve `AgenticSystem.forward()` with empty-diff validation/retry logic.
- Evidence: `initial_swe/default_agent/metadata.json`, `output_hgm/gpt55_nemotron3_smoke_retry/initial/metadata.json`
- Notes for NVIDIA: This is not yet a definitive model bug. It may be prompt, task, harness, or model behavior. Track rate across more tasks before escalating as a model-quality issue.

### 2026-04-29 - Canary checks need sufficient `max_tokens`

- Component: inference endpoint validation
- Severity: low
- Status: mitigated in manual checks
- GitHub issue: https://github.com/NVIDIA-dev/dburkhardt-HGM/issues/4
- Repro command or path: minimal chat completion health checks with very small `max_tokens`
- Expected: A simple "ok" health check should return enough content to confirm the model is callable.
- Actual: Very small output budgets can make canary results ambiguous. Direct canaries for GPT-5.5 and Nemotron 3 Super were reliable with `max_tokens` around 32.
- Impact: Overly tiny health checks can look like model/service failure when the request is simply too constrained.
- Workaround: Use `max_tokens: 32` or similar for model-specific smoke checks.
- Evidence: direct manual canary calls during backend migration
- Notes for NVIDIA: Not an endpoint defect; included to keep future reports from confusing output-budget issues with availability issues.

### 2026-04-29 - Current smoke run still in child SWE-bench evaluation

- Component: HGM/Nemotron 3 Super experiment status
- Severity: observation
- Status: open
- Repro command or path: `python3 hgm.py --self_improve_llm gpt-5.5 --diagnose_llm gpt-5.5 --downstream_llm nemotron-3-super --max_task_evals 1 --max_workers 1 --self_improve_timeout 900 --evaluation_timeout 900 --output_dir output_hgm/gpt55_nemotron3_smoke_retry`
- Expected: Self-improvement creates a child patch, then the child is evaluated on one SWE-bench task.
- Actual: Self-improvement completed and emitted `model_patch.diff`; the child eval is running on `django__django-12308`.
- Impact: No final performance result yet.
- Workaround: None needed; wait for run completion unless it exceeds timeout.
- Evidence: `output_hgm/gpt55_nemotron3_smoke_retry/20260429_224738_209079/model_patch.diff`, `output_hgm/gpt55_nemotron3_smoke_retry/20260429_224738_209079/predictions/20260429_224738_209079_1/django__django-12308_docker.log`
- Notes for NVIDIA: This entry should be updated after the active eval completes.

### 2026-04-29 23:05 UTC - Nemotron 3 Super spawns repeated idle interactive shell tool calls

- Component: Nemotron 3 Super model behavior
- Severity: high for agentic tool workflows
- Status: open
- GitHub issue: https://github.com/NVIDIA-dev/dburkhardt-HGM/issues/5
- Repro command or path: active HGM child evaluation for `django__django-12308` using `nvidia/nvidia/nemotron-3-super-v3`
- Expected: The model should use shell tools only for concrete repository inspection/test commands and should finish or proceed to validation after making a patch.
- Actual: The eval container accumulated many idle `/bin/bash -i` processes while the agent transcript grew beyond 1.1 MB. Initial inspection found 39 `ChatCompletion` tool-call turns and 39 `Tool Used` entries. The final saved transcript contained 87 Nemotron calls with about 1,709,280 prompt tokens, 116,794 completion tokens, and 1,826,074 total tokens. The last tool calls were mostly `bash` searches for tests, after repeated `editor`/file overwrite activity against `/testbed/django/contrib/admin/utils.py`.
- Impact: The run appears to be spending most of its budget in an inefficient tool loop, increasing endpoint usage and timeout risk. This also makes downstream cost accounting difficult because many tokens are consumed without clear progress.
- Workaround: None applied to the active run. Future mitigation could include stronger tool-call stopping criteria, max idle-shell detection, transcript-size limits, or model prompt/tool policy changes.
- Evidence: In-container files/processes during run `output_hgm/gpt55_nemotron3_smoke_retry/20260429_224738_209079`: `/hgm/django__django-12308.md`, active container `sweb.eval.django__django-12308.20260429_225517_399838`, and `ps aux` showing many `/bin/bash -i` processes.
- Notes for NVIDIA: This looks like a Nemotron tool-use reliability/performance issue, not an inference transport failure. It is related to, but distinct from, the earlier `bash echo` completion issue.
