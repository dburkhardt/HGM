# HGM Rollout Evidence Workbench Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a local operator web UI for exploring the completed NVIDIA HGM rollout archive.

**Architecture:** Add a `webui/` app with a FastAPI backend that indexes archive files into typed Pydantic models and a Vite React TypeScript frontend that renders the operator Evidence Workbench. The backend is read-only and can serve the built frontend on one port for SSH forwarding.

**Tech Stack:** FastAPI, Pydantic, Uvicorn, Vite, React, TypeScript, TanStack Query, ECharts, React Flow, lucide-react, Vitest, Playwright optional smoke.

---

### Task 1: Backend Archive Parser

**Files:**
- Create: `webui/backend/hgm_workbench/__init__.py`
- Create: `webui/backend/hgm_workbench/models.py`
- Create: `webui/backend/hgm_workbench/archive_locator.py`
- Create: `webui/backend/hgm_workbench/json_stream.py`
- Create: `webui/backend/hgm_workbench/indexer.py`
- Create: `webui/backend/tests/test_indexer.py`

- [ ] **Step 1: Write failing parser tests**

Create `webui/backend/tests/test_indexer.py` with tests that build a tiny archive fixture and assert:

```python
from hgm_workbench.indexer import ArchiveIndexer
from hgm_workbench.json_stream import parse_json_objects

def test_parse_json_objects_handles_pretty_concatenated_objects():
    text = '{\n  "n_task_evals": 1,\n  "nodes": []\n}\n{\n  "n_task_evals": 2,\n  "nodes": []\n}\n'
    assert [obj["n_task_evals"] for obj in parse_json_objects(text)] == [1, 2]

def test_archive_indexer_builds_stage_summary(tmp_path):
    archive = write_minimal_archive(tmp_path)
    index = ArchiveIndexer(archive).build()
    assert index.summary.verified_artifacts == 2
    assert index.summary.estimated_billable_usd == 12.5
    assert index.stages[0].label == "trend_a"
    assert index.stages[0].actual_evals == 2
```

- [ ] **Step 2: Run tests to verify RED**

Run:

```bash
PYTHONPATH=webui/backend python3 -m pytest webui/backend/tests/test_indexer.py -q
```

Expected: fail with `ModuleNotFoundError: No module named 'hgm_workbench'`.

- [ ] **Step 3: Implement parser and models**

Implement:

- Pydantic models for archive summary, stages, performance rows, lineage nodes/edges, node details, diff summaries, failure events, and file entries.
- `parse_json_objects(text)` using `json.JSONDecoder().raw_decode`.
- `ArchiveLocator` that resolves `HGM_ARCHIVE_DIR`, local `archives/`, or parent repo archive when running from `.worktrees/`.
- `ArchiveIndexer.build()` that reads manifest, README, stage JSON, performance CSV, ledger CSV, best node JSON, and metadata object streams.

- [ ] **Step 4: Run parser tests to verify GREEN**

Run:

```bash
PYTHONPATH=webui/backend python3 -m pytest webui/backend/tests/test_indexer.py -q
```

Expected: pass.

### Task 2: Backend API

**Files:**
- Create: `webui/backend/hgm_workbench/app.py`
- Create: `webui/backend/hgm_workbench/routers/__init__.py`
- Create: `webui/backend/hgm_workbench/routers/archive.py`
- Create: `webui/backend/hgm_workbench/routers/stages.py`
- Create: `webui/backend/hgm_workbench/routers/performance.py`
- Create: `webui/backend/hgm_workbench/routers/lineage.py`
- Create: `webui/backend/hgm_workbench/routers/nodes.py`
- Create: `webui/backend/hgm_workbench/routers/failures.py`
- Create: `webui/backend/tests/test_api.py`
- Create: `webui/backend/requirements.txt`

- [ ] **Step 1: Write failing API tests**

Create tests using `fastapi.testclient.TestClient` that assert:

```python
def test_api_summary_and_stages(client):
    assert client.get("/api/archive/summary").status_code == 200
    stages = client.get("/api/stages").json()
    assert stages[0]["label"] == "trend_a"

def test_file_endpoint_rejects_path_traversal(client):
    response = client.get("/api/archive/file", params={"path": "../../etc/passwd"})
    assert response.status_code == 400
```

- [ ] **Step 2: Run API tests to verify RED**

Run:

```bash
PYTHONPATH=webui/backend python3 -m pytest webui/backend/tests/test_api.py -q
```

Expected: fail because API files do not exist.

- [ ] **Step 3: Implement FastAPI routers**

Implement:

- `create_app(archive_dir: Path | None = None, output_root: Path | None = None) -> FastAPI`
- Cached `ArchiveIndex` in `app.state`.
- Endpoints from the design spec.
- `GET /api/archive/file` constrained to archive/output roots using resolved paths.
- Static frontend serving if `webui/frontend/dist/index.html` exists.

- [ ] **Step 4: Run API tests to verify GREEN**

Run:

```bash
PYTHONPATH=webui/backend python3 -m pytest webui/backend/tests/test_api.py -q
```

Expected: pass.

### Task 3: Frontend Scaffold And API Client

**Files:**
- Create: `webui/frontend/package.json`
- Create: `webui/frontend/index.html`
- Create: `webui/frontend/tsconfig.json`
- Create: `webui/frontend/vite.config.ts`
- Create: `webui/frontend/src/main.tsx`
- Create: `webui/frontend/src/api.ts`
- Create: `webui/frontend/src/types.ts`
- Create: `webui/frontend/src/test/setup.ts`
- Create: `webui/frontend/src/api.test.ts`

- [ ] **Step 1: Write failing frontend transform tests**

Test `buildPerformanceSeries()` and `stageCompletionLabel()` with small records.

- [ ] **Step 2: Run tests to verify RED**

Run:

```bash
cd webui/frontend && npm test -- --run src/api.test.ts
```

Expected: fail because package/app files do not exist.

- [ ] **Step 3: Implement Vite React scaffold**

Add package scripts:

- `dev`
- `build`
- `test`
- `preview`

Install dependencies:

- `@vitejs/plugin-react`
- `vite`
- `typescript`
- `react`
- `react-dom`
- `@tanstack/react-query`
- `echarts`
- `echarts-for-react`
- `@xyflow/react`
- `lucide-react`
- `vitest`
- `@testing-library/react`
- `@testing-library/jest-dom`
- `jsdom`

Implement typed fetch helpers and pure chart/stage transform helpers.

- [ ] **Step 4: Run frontend tests to verify GREEN**

Run:

```bash
cd webui/frontend && npm test -- --run src/api.test.ts
```

Expected: pass.

### Task 4: Operator UI Pages

**Files:**
- Create: `webui/frontend/src/App.tsx`
- Create: `webui/frontend/src/styles.css`
- Create: `webui/frontend/src/components/Layout.tsx`
- Create: `webui/frontend/src/components/StatusCard.tsx`
- Create: `webui/frontend/src/components/StageGlossary.tsx`
- Create: `webui/frontend/src/components/PerformanceChart.tsx`
- Create: `webui/frontend/src/components/LineagePreview.tsx`
- Create: `webui/frontend/src/components/NodeDrawer.tsx`
- Create: `webui/frontend/src/pages/Overview.tsx`
- Create: `webui/frontend/src/pages/Performance.tsx`
- Create: `webui/frontend/src/pages/Lineage.tsx`
- Create: `webui/frontend/src/pages/Nodes.tsx`
- Create: `webui/frontend/src/pages/Failures.tsx`
- Create: `webui/frontend/src/pages/Archive.tsx`
- Create: `webui/frontend/src/App.test.tsx`

- [ ] **Step 1: Write failing UI smoke tests**

Render `App` with mocked fetch responses and assert:

```typescript
expect(screen.getByText(/Run Ladder/i)).toBeInTheDocument()
expect(screen.getByText(/trend_c/i)).toBeInTheDocument()
expect(screen.getByText(/Figure 1 Panel 2 Analog/i)).toBeInTheDocument()
```

- [ ] **Step 2: Run tests to verify RED**

Run:

```bash
cd webui/frontend && npm test -- --run src/App.test.tsx
```

Expected: fail because components do not exist.

- [ ] **Step 3: Implement pages and components**

Implement the lineage-forward Overview and all top-level pages. Use responsive
layouts with stable card dimensions, visible caveats, stage glossary, chart, and
node/failure/archive drilldowns.

- [ ] **Step 4: Run UI tests to verify GREEN**

Run:

```bash
cd webui/frontend && npm test -- --run src/App.test.tsx
```

Expected: pass.

### Task 5: Local Hosting And Verification

**Files:**
- Create: `webui/run_workbench.py`
- Create: `webui/README.md`
- Modify: `webui/backend/hgm_workbench/app.py`

- [ ] **Step 1: Add startup helper**

Implement a Python entrypoint:

```bash
python3 webui/run_workbench.py --host 0.0.0.0 --port 8787 --archive-dir /home/ubuntu/git-repos/HGM/archives/hgm_nvidia_rollout_20260430T221349Z
```

- [ ] **Step 2: Build frontend**

Run:

```bash
cd webui/frontend && npm run build
```

Expected: Vite production build succeeds.

- [ ] **Step 3: Run full verification**

Run:

```bash
PYTHONPATH=webui/backend python3 -m pytest webui/backend/tests -q
cd webui/frontend && npm test -- --run && npm run build
```

Expected: all pass.

- [ ] **Step 4: Start local server**

Run the server on port `8787`, verify:

```bash
curl -sSf http://127.0.0.1:8787/api/archive/summary
curl -sSf http://127.0.0.1:8787/
```

Expected: API JSON and app HTML are returned.

