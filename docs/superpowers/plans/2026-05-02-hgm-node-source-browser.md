# HGM Node Source Browser Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make every HGM node browseable as a real source snapshot, with URL-deep-linked file views and a Git-friendly export path.

**Architecture:** The backend materializes a node source snapshot by copying the run's `initial/src` tree and recursively applying parent-node patches through the selected node. FastAPI exposes node source indexes and file content. The React run detail page adds a `Files` tab that selects a node, lists source files, previews code, and preserves `fileNode` / `filePath` in the URL.

**Tech Stack:** FastAPI, Pydantic, pytest, React, TanStack Query, TypeScript, Vitest, Vite.

---

### Task 1: Backend Node Source Snapshot API

**Files:**
- Modify: `webui/backend/hgm_workbench/models.py`
- Create: `webui/backend/hgm_workbench/source_snapshots.py`
- Modify: `webui/backend/hgm_workbench/routers/nodes.py`
- Modify: `webui/backend/hgm_workbench/app.py`
- Test: `webui/backend/tests/test_api.py`

- [ ] **Step 1: Add failing tests**

Add API tests that create `initial/src/coding_agent.py`, create a node `model_patch.diff`, assert `/api/nodes/{run}/{commit}/source` lists `coding_agent.py`, assert `/source/file?path=coding_agent.py` returns patched content, and assert traversal is rejected.

- [ ] **Step 2: Run tests and confirm RED**

Run:

```bash
PYTHONPATH=webui/backend python3 -m pytest webui/backend/tests/test_api.py -q
```

Expected: source endpoints return `404`.

- [ ] **Step 3: Implement source materializer**

Create a small backend service that validates paths, copies `initial/src`, recursively materializes parents, applies `model_patch.diff` with `git apply`, filters generated/cache directories, and returns file metadata plus file content.

- [ ] **Step 4: Run backend tests and confirm GREEN**

Run:

```bash
PYTHONPATH=webui/backend python3 -m pytest webui/backend/tests -q
```

Expected: all backend tests pass.

### Task 2: Run Files Tab

**Files:**
- Modify: `webui/frontend/src/types.ts`
- Modify: `webui/frontend/src/api.ts`
- Modify: `webui/frontend/src/App.tsx`
- Modify: `webui/frontend/src/pages/RunDetail.tsx`
- Create: `webui/frontend/src/pages/NodeFiles.tsx`
- Modify: `webui/frontend/src/App.test.tsx`
- Modify: `webui/frontend/src/styles.css`

- [ ] **Step 1: Add failing frontend test**

Add a Vitest test that opens a run, clicks `Files`, sees a node selector, clicks `coding_agent.py`, sees patched source text, and verifies the URL contains `tab=files`, `fileNode=commit_best`, and `filePath=coding_agent.py`.

- [ ] **Step 2: Run test and confirm RED**

Run:

```bash
cd webui/frontend && npm test -- --run src/App.test.tsx
```

Expected: missing `Files` tab/source browser assertions fail.

- [ ] **Step 3: Implement React file browser**

Add file-node and file-path route state, add API calls for node source summaries and file content, rename the run tab from `Artifacts` to `Files`, and render a two-pane node/file/source viewer.

- [ ] **Step 4: Run frontend tests and build**

Run:

```bash
cd webui/frontend && npm test -- --run
cd webui/frontend && npm run build
```

Expected: all tests and production build pass.

### Task 3: Docs, Live Smoke, Commit

**Files:**
- Modify: `webui/README.md`
- Modify: `webui/RUN_LOGGING.md`
- Modify: `.gitignore`

- [ ] **Step 1: Document storage model**

Document that Git/GitHub should hold source snapshots and concise metadata while bulky harness logs stay in archive/object storage.

- [ ] **Step 2: Verify live server**

Restart `hgm-workbench-49825.service`, open `?page=run&run=...&tab=files`, select `coding_agent.py`, and verify the source preview renders on port `49825`.

- [ ] **Step 3: Commit**

Commit with:

```bash
git add .
git commit -m "feat: add node source file browser"
```
