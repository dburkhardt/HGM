# HGM Workbench Troubleshooting

This file records issues encountered while building and serving the local HGM
Rollout Evidence Workbench. Do not put API keys, full token values, private
prompts, or proprietary data here.

## 2026-05-02 - UI Smoke Test Waited On Static Text

- Component: React/Vitest smoke test
- Symptom: `src/App.test.tsx` failed to find `trend_c`, while the DOM showed
  only empty data panels.
- Root cause: the test waited for `Run Ladder`, a static heading rendered
  before TanStack Query finished loading mocked API data.
- Fix: wait for archive-backed stage data instead, using
  `screen.getAllByText(/trend_c/i)`.
- Verification:

```bash
cd webui/frontend && npm test -- --run src/App.test.tsx
```

## 2026-05-02 - Vite Build Failed On `Map.groupBy`

- Component: frontend TypeScript build
- Symptom:

```text
src/pages/Failures.tsx: Property 'groupBy' does not exist on type 'MapConstructor'
```

- Root cause: `Map.groupBy` requires a newer ES library target than this Vite
  app uses.
- Fix: replace `Map.groupBy` with a typed reducer that works with the current
  target.
- Verification:

```bash
cd webui/frontend && npm run build
```

## 2026-05-02 - SPA Fallback Converted Missing API Routes Into Exceptions

- Component: FastAPI static frontend fallback
- Symptom: when `webui/frontend/dist` existed, `GET /api/does-not-exist`
  raised `FileNotFoundError` instead of returning an API 404.
- Root cause: the catch-all frontend route handled unknown `/api/...` paths and
  raised a filesystem exception.
- Fix: add a regression test and return `HTTPException(status_code=404)` for
  unknown API paths in the fallback route.
- Verification:

```bash
PYTHONPATH=webui/backend python3 -m pytest webui/backend/tests/test_api.py -q
```

## 2026-05-02 - Old SSH-Forwarded Port Was Still Held By Brainstorm UI

- Component: local hosting
- Symptom: port `49825` was occupied by a temporary Node `server.cjs` process
  from the brainstorming visual companion.
- Root cause: the transient system service was still active, but
  `systemctl stop hgm-brainstorm-49825.service` required interactive auth.
- Fix: identify and stop the known process directly, then start the workbench as
  a user-scoped transient service:

```bash
kill <brainstorm-ui-pid>
systemd-run --user --unit=hgm-workbench-49825 \
  --working-directory=/home/ubuntu/git-repos/HGM/.worktrees/hgm-webui \
  --setenv=PYTHONPATH=/home/ubuntu/git-repos/HGM/.worktrees/hgm-webui/webui/backend \
  /usr/bin/python3 webui/run_workbench.py \
  --host 0.0.0.0 \
  --port 49825 \
  --archive-dir /home/ubuntu/git-repos/HGM/archives/hgm_nvidia_rollout_20260430T221349Z
```

- Verification:

```bash
systemctl --user status hgm-workbench-49825.service --no-pager
curl -sSf http://127.0.0.1:49825/api/archive/summary
curl -sSf http://127.0.0.1:49825/
```

## 2026-05-02 - Browser Smoke Needed Playwright Runtime Dependencies

- Component: browser verification
- Symptom: `npx playwright screenshot ...` failed first because Chromium was
  not installed, then because `libatk-1.0.so.0` was missing.
- Root cause: Playwright was available through `npx`, but this VM did not yet
  have the browser binary or Linux runtime packages.
- Fix:

```bash
cd webui/frontend
npx --yes playwright install chromium
npx --yes playwright install-deps chromium
```

- Verification:

```bash
npx --yes playwright screenshot \
  --browser=chromium \
  --viewport-size=1440,1000 \
  --wait-for-selector=.stage-card \
  --timeout=30000 \
  http://127.0.0.1:49825 \
  /tmp/hgm-workbench-overview-cumulative.png
```

## 2026-05-02 - Browser Screenshot Captured Before Async Data Loaded

- Component: browser verification
- Symptom: the first screenshot showed summary data but empty stage, chart, and
  lineage panels with a `Loading archive` pill.
- Root cause: Playwright's CLI screenshot waited for page load, not for the
  large asynchronous API requests to complete.
- Fix: wait for `.stage-card` before capturing screenshots.
- Verification: the loaded screenshot shows the `703` total evals, all five
  stage cards, lineage preview nodes, and populated chart.

## 2026-05-02 - Figure 1 Analog Used Stage-Local Eval Counters

- Component: frontend performance chart
- Symptom: the chart connected independent stage runs on a repeated `0-250`
  x-axis, producing a misleading line for the rollout chronology.
- Root cause: performance rows report `n_task_evals` local to each stage, while
  the chart title promised cumulative HGM task evals.
- Fix: add a transform test, offset each stage by prior completed evals, and
  render one ECharts line series per stage.
- Verification:

```bash
cd webui/frontend && npm test -- --run src/api.test.ts
```

## 2026-05-02 - Run Ladder Labels Were Confused With A Single Run

- Component: workbench run logging
- Symptom: smoke, Trend A, Trend B, Trend C, and Trend D were easy to read as one long rollout stage sequence instead of separate HGM executions.
- Root cause: the archive UI exposed stage labels from the original budget ladder, but did not have a registry-level ontology for named runs, experiment groups, configs, and saved aggregate views.
- Fix: add `webui_data/runs.json` as the local run registry, seed the group `initial test with nemotron`, add Runs and Compare pages, and document the workflow in `webui/RUN_LOGGING.md`.
- Verification:

```bash
PYTHONPATH=webui/backend python3 -m pytest webui/backend/tests/test_registry.py webui/backend/tests/test_api.py -q
cd webui/frontend && npm test -- --run src/App.test.tsx src/api.test.ts
```

## 2026-05-02 - Live Curl Ran Before Restarted Workbench Accepted Connections

- Component: local hosting
- Symptom: immediate `curl` checks against `http://127.0.0.1:49825` returned `Connection refused` after restarting `hgm-workbench-49825.service`.
- Root cause: the transient service was active in systemd, but Uvicorn had not completed archive indexing and startup yet. Logs showed about six seconds between systemd start and `Application startup complete`.
- Fix: check `systemctl --user status hgm-workbench-49825.service --no-pager` or wait for `Application startup complete` in `journalctl --user -u hgm-workbench-49825.service` before running live curl checks.
- Verification:

```bash
journalctl --user -u hgm-workbench-49825.service --since '5 minutes ago' --no-pager
curl -sSf http://127.0.0.1:49825/api/runs | python3 -m json.tool
```

## 2026-05-02 - Runs Page Rendered But Rows Were Not Clickable

- Component: frontend run registry UI
- Symptom: the Runs page displayed run rows, but clicking a row did not open any run-level detail.
- Root cause: test coverage only asserted that registry text rendered. `RunsPage` used static `<article>` rows and only the small nested `best node` / `lineage` controls had click handlers.
- Fix: add an interaction test, make each run row selectable by mouse or keyboard, simplify the table columns, and move config/evidence details into a `Run Details` drawer.
- Verification:

```bash
cd webui/frontend && npm test -- --run src/App.test.tsx
npx --yes --package=playwright -- sh -lc 'NODE_PATH=$(dirname $(dirname $(command -v playwright))) node <<'"'"'JS'"'"'
const { chromium } = require("playwright");
(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  await page.goto("http://127.0.0.1:49825", { waitUntil: "networkidle" });
  await page.getByText("blue-anvil").click();
  await page.getByText("Run Details").waitFor({ timeout: 10000 });
  await page.screenshot({ path: "/tmp/hgm-workbench-run-click.png", fullPage: true });
  await browser.close();
})();
JS'
```

## 2026-05-02 - Browser Smoke Script Could Not Require Playwright Locally

- Component: browser verification
- Symptom: a direct `node` smoke script failed with `Error: Cannot find module 'playwright'` from `webui/frontend`.
- Root cause: Playwright is not a direct frontend dependency. Earlier browser checks used `npx --package=playwright` to provide it for one-off verification.
- Fix: run browser smoke checks through the existing `npx --yes --package=playwright` pattern instead of requiring a local dependency.
- Verification:

```bash
cd webui/frontend
npx --yes --package=playwright -- sh -lc 'NODE_PATH=$(dirname $(dirname $(command -v playwright))) node smoke.js'
```
