import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { App } from "./App";

vi.mock("echarts-for-react", () => ({
  default: () => <div data-testid="echarts">Mock chart</div>
}));

const summary = {
  archive_dir: "/archive",
  tarball_path: "/archive.tar.gz",
  verified_artifacts: 10039,
  estimated_billable_usd: 288.67,
  run_count: 5,
  best_run_id: "rollout_trend_b",
  best_commit_id: "commit_best",
  best_mean_utility: 1,
  best_num_evals: 5,
  generated_at: "2026-05-02T17:46:37+00:00",
  warnings: ["Archived best node is low-confidence because it has fewer than 10 evals."]
};

const stages = [
  {
    label: "trend_c",
    run_id: "rollout_trend_c",
    description: "Partial run",
    seed: 44,
    planned_evals: 250,
    actual_evals: 33,
    max_workers: 12,
    started_at: null,
    returncode: 0,
    command: [],
    output_dir: null,
    caveats: ["Partial: completed 33 of 250 planned evals."]
  }
];

const performance = [
  {
    run_id: "rollout_trend_b",
    stage_label: "trend_b",
    checkpoint_index: 106,
    n_task_evals: 102,
    node_count: 16,
    total_node_evals: 277,
    best_commit_id: "commit_best",
    best_parent_id: 1,
    best_mean_utility: 1,
    best_num_evals: 5,
    low_confidence: true,
    partial_stage: false
  }
];

const lineageRuns = ["rollout_trend_b"];
const lineage = {
  run_id: "rollout_trend_b",
  stage_label: "trend_b",
  n_task_evals: 250,
  nodes: [
    {
      id: 1,
      parent_id: null,
      commit_id: "commit_parent",
      mean_utility: 0.5,
      num_evals: 12,
      low_confidence: false,
      selected_best: false,
      robust_candidate: false,
      source: "archive"
    },
    {
      id: 2,
      parent_id: 1,
      commit_id: "commit_best",
      mean_utility: 1,
      num_evals: 5,
      low_confidence: true,
      selected_best: true,
      robust_candidate: false,
      source: "archive"
    },
    {
      id: 3,
      parent_id: 2,
      commit_id: "commit_child",
      mean_utility: 0.75,
      num_evals: 4,
      low_confidence: true,
      selected_best: false,
      robust_candidate: false,
      source: "archive"
    }
  ],
  edges: [
    { source: 1, target: 2 },
    { source: 2, target: 3 }
  ]
};
const failures = [
  {
    stage_label: "trend_c",
    category: "json_decode",
    message: "JSONDecodeError",
    path: "stage_trend_c.log",
    line_number: 1,
    severity: "error"
  }
];
const files = [{ path: "reports/best_node.json", size_bytes: 279, sha256: "abc", kind: "text" }];
const sourceSummary = {
  run_id: "rollout_trend_b",
  commit_id: "commit_best",
  root_path: "/tmp/source_snapshots/rollout_trend_b/commit_best",
  applied: true,
  error: null,
  files: [
    { path: "README.md", name: "README.md", size_bytes: 12, kind: "text", language: "markdown" },
    { path: "coding_agent.py", name: "coding_agent.py", size_bytes: 120, kind: "text", language: "python" }
  ]
};
const sourceContent = {
  path: "coding_agent.py",
  size_bytes: 120,
  kind: "text",
  language: "python",
  content: "def forward():\n    return 'patched'\n",
  truncated: false
};
const runs = [
  {
    run: {
      id: "run_hgm_nvidia_20260430_trend_a",
      codename: "green-signal",
      display_name: "Trend Run A",
      group: "initial test with nemotron",
      job_type: "budget_ladder_stage",
      status: "completed",
      tags: ["trend"],
      notes: "First independent trend run to look for improvement signal.",
      archive_dir: "/archive",
      archive_run_id: "rollout_trend_a",
      output_dir: "/archive/runs/trend_a",
      created_at: "2026-04-30T21:13:49Z",
      config: {
        self_improve_llm: "gpt-5.5",
        diagnose_llm: "gpt-5.5",
        downstream_llm: "nemotron-3-super",
        task_subset: "SWE-Verified-60",
        alpha: 0.6,
        beta: 1.0,
        cool_down: false,
        seed: 42,
        planned_evals: 150,
        max_workers: 12
      }
    },
    metrics: {
      actual_evals: 150,
      planned_evals: 150,
      estimated_billable_usd: 0,
      best_mean_utility: 0.625,
      best_commit_id: "commit_trend_a",
      best_num_evals: 8,
      low_confidence: true,
      failure_count: 3,
      artifact_count: 10039,
      partial: false,
      warnings: []
    }
  },
  {
    run: {
      id: "run_hgm_nvidia_20260430_trend_b",
      codename: "blue-anvil",
      display_name: "Trend Run B",
      group: "initial test with nemotron",
      job_type: "budget_ladder_stage",
      status: "completed",
      tags: ["trend"],
      notes: "Independent HGM execution using the same initial rollout config.",
      archive_dir: "/archive",
      archive_run_id: "rollout_trend_b",
      output_dir: "/archive/runs/trend_b",
      created_at: "2026-04-30T22:13:49Z",
      config: {
        self_improve_llm: "gpt-5.5",
        diagnose_llm: "gpt-5.5",
        downstream_llm: "nemotron-3-super",
        task_subset: "SWE-Verified-60",
        alpha: 0.6,
        beta: 1.0,
        cool_down: false,
        seed: 43,
        planned_evals: 250,
        max_workers: 12
      }
    },
    metrics: {
      actual_evals: 250,
      planned_evals: 250,
      estimated_billable_usd: 0,
      best_mean_utility: 1,
      best_commit_id: "commit_best",
      best_num_evals: 5,
      low_confidence: true,
      failure_count: 0,
      artifact_count: 10039,
      partial: false,
      warnings: []
    }
  }
];
const groups = [
  {
    group: "initial test with nemotron",
    display_name: "Initial Test With Nemotron",
    run_count: 2,
    actual_evals: 400,
    estimated_billable_usd: 0,
    best_score_max: 1,
    failure_count: 3
  }
];
const views = [
  {
    id: "view_initial_test_with_nemotron",
    display_name: "Initial Test With Nemotron",
    filter: { group: "initial test with nemotron", job_type: null, tags: [], run_ids: [] },
    aggregate: { x: "n_task_evals", y: "best_mean_utility", function: "mean", range: "minmax" }
  }
];
const aggregate = {
  view_id: "view_initial_test_with_nemotron",
  group: "initial test with nemotron",
  function: "mean",
  points: [
    {
      x: 250,
      value: 1,
      samples: 1,
      minimum: 1,
      maximum: 1
    }
  ]
};

describe("App", () => {
  beforeEach(() => {
    window.history.replaceState(null, "", "/");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const path = String(url);
        const body = path.includes("/summary")
          ? summary
          : path.includes("/api/views/")
            ? aggregate
            : path.endsWith("/api/runs")
              ? runs
              : path.endsWith("/api/run-groups")
                ? groups
                : path.endsWith("/api/views")
                  ? views
                  : path.endsWith("/api/stages")
                    ? stages
                    : path.endsWith("/api/performance")
                      ? performance
                      : path.endsWith("/api/lineage")
                        ? lineageRuns
                        : path.includes("/api/lineage/")
                          ? lineage
                          : path.includes("/source/file")
                            ? sourceContent
                            : path.includes("/source")
                              ? sourceSummary
                          : path.includes("/api/nodes/")
                            ? {
                                run_id: "rollout_trend_b",
                                stage_label: "trend_b",
                                commit_id: "commit_best",
                                node_id: 2,
                                parent_id: 1,
                                children: [3],
                                mean_utility: 1,
                                num_evals: 5,
                                low_confidence: true,
                                selected_best: true,
                                robust_candidate: false,
                                artifact_paths: {},
                                diff: {
                                  available: true,
                                  source: "local_output",
                                  path: "/tmp/model_patch.diff",
                                  files_changed: ["coding_agent.py", "__pycache__/coding_agent.cpython-310.pyc"],
                                  additions: 4,
                                  deletions: 1,
                                  raw:
                                    "diff --git a/coding_agent.py b/coding_agent.py\n" +
                                    "index f24fdf7..dfafdfd 100644\n" +
                                    "--- a/coding_agent.py\n" +
                                    "+++ b/coding_agent.py\n" +
                                    "@@ -1,4 +1,7 @@\n" +
                                    " import argparse\n" +
                                    "+import json\n" +
                                    "+import tempfile\n" +
                                    " import logging\n" +
                                    "-def forward(self, timeout=3600):\n" +
                                    "+def _build_forward_instruction(self, repo_dir=None, adaptive_context=None):\n" +
                                    "diff --git a/__pycache__/coding_agent.cpython-310.pyc b/__pycache__/coding_agent.cpython-310.pyc\n" +
                                    "Binary files differ\n"
                                }
                              }
                          : path.endsWith("/api/failures")
                            ? failures
                            : path.endsWith("/api/archive/files")
                              ? files
                              : {};
        return new Response(JSON.stringify(body), {
          status: 200,
          headers: { "Content-Type": "application/json" }
        });
      })
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("renders the operator overview with stage glossary and chart labels", async () => {
    render(<App />);

    await waitFor(() => expect(screen.getByText(/blue-anvil/i)).toBeInTheDocument());
    expect(screen.getAllByText("Runs").length).toBeGreaterThan(0);
    expect(screen.getByText("Compare")).toBeInTheDocument();

    fireEvent.click(screen.getByText("Overview"));
    await waitFor(() => expect(screen.getAllByText(/trend_c/i).length).toBeGreaterThan(0));
    expect(screen.getByText(/Budget Ladder Runs/i)).toBeInTheDocument();
    expect(screen.getByText(/independent HGM executions/i)).toBeInTheDocument();
    expect(screen.getByText(/Run Ladder/i)).toBeInTheDocument();
    expect(screen.getByText(/Figure 1 Panel 2 Analog/i)).toBeInTheDocument();
    expect(screen.getByText(/HGM Lineage Preview/i)).toBeInTheDocument();
    expect(screen.getAllByText(/low-confidence/i).length).toBeGreaterThan(0);
  });

  it("opens run details when a run row is clicked", async () => {
    render(<App />);

    await waitFor(() => expect(screen.getByText(/blue-anvil/i)).toBeInTheDocument());
    fireEvent.click(screen.getByText(/blue-anvil/i));

    expect(screen.getByText("Run Details")).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Summary" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Lineage" })).toBeInTheDocument();
    expect(screen.getByText("SWE-Verified-60")).toBeInTheDocument();
    expect(window.location.search).toContain("page=run");
    expect(window.location.search).toContain("run=rollout_trend_b");
  });

  it("groups runs with per-run descriptions and metric definitions", async () => {
    render(<App />);

    await waitFor(() => expect(screen.getByText(/blue-anvil/i)).toBeInTheDocument());
    expect(screen.getByText("Description")).toBeInTheDocument();
    expect(screen.getByText(/First independent trend run/i)).toBeInTheDocument();
    expect(screen.getByText(/Independent HGM execution using/i)).toBeInTheDocument();
    expect(screen.getByText(/initial test with nemotron/i)).toBeInTheDocument();
    expect(screen.getByText("(2 runs)")).toBeInTheDocument();
    expect(screen.getByText("400")).toBeInTheDocument();
    expect(screen.queryByText(/0\.667 best/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/400 total/i)).not.toBeInTheDocument();
    expect(screen.getByLabelText(/Score: Mean utility.*Higher is better/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Evals: Completed task evaluations/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Failures: Parsed failure events.*Lower is better/i)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Collapse Initial Test With Nemotron/i }));
    expect(screen.queryByText(/blue-anvil/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Expand Initial Test With Nemotron/i }));
    expect(screen.getByText(/blue-anvil/i)).toBeInTheDocument();
  });

  it("normalizes legacy lineage URLs to the run lineage tab", async () => {
    window.history.replaceState(null, "", "/?page=lineage&run=rollout_trend_b");
    render(<App />);

    await waitFor(() => expect(screen.getByRole("heading", { name: "Run Details" })).toBeInTheDocument());
    expect(screen.getByRole("tab", { name: "Lineage" })).toHaveClass("active");
    expect(screen.queryByRole("combobox", { name: "Run" })).not.toBeInTheDocument();
    expect(window.location.search).toContain("page=run");
    expect(window.location.search).toContain("run=rollout_trend_b");
    expect(window.location.search).toContain("tab=lineage");
  });

  it("updates the URL when opening run lineage and node details", async () => {
    render(<App />);

    await waitFor(() => expect(screen.getByText(/blue-anvil/i)).toBeInTheDocument());
    fireEvent.click(screen.getByText(/blue-anvil/i));
    fireEvent.click(screen.getByRole("tab", { name: "Lineage" }));

    await waitFor(() => expect(screen.getByRole("heading", { name: "Lineage" })).toBeInTheDocument());
    expect(window.location.search).toContain("page=run");
    expect(window.location.search).toContain("run=rollout_trend_b");
    expect(window.location.search).toContain("tab=lineage");

    fireEvent.click(screen.getByRole("button", { name: "Runs" }));
    fireEvent.click(screen.getByText(/blue-anvil/i));
    fireEvent.click(screen.getByRole("button", { name: "Open best node" }));

    await waitFor(() => expect(window.location.search).toContain("node=commit_best"));
    expect(window.location.search).toContain("run=rollout_trend_b");
  });

  it("explains node metrics, filters generated diff noise, and links related nodes", async () => {
    render(<App />);

    await waitFor(() => expect(screen.getByText(/blue-anvil/i)).toBeInTheDocument());
    fireEvent.click(screen.getByText(/blue-anvil/i));
    fireEvent.click(screen.getByRole("button", { name: "Open best node" }));

    await waitFor(() => expect(screen.getByRole("heading", { name: "Node Detail" })).toBeInTheDocument());
    expect(screen.getByText(/Mean utility from archived task evaluations/i)).toBeInTheDocument();
    expect(screen.getByText(/fewer than 10 task evaluations/i)).toBeInTheDocument();
    expect(screen.getByText(/Number of task evaluations that contributed/i)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Parent 1 commit_parent/i })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Child 3 commit_child/i })).toBeInTheDocument();
    expect(screen.getByText(/Biggest change/i)).toBeInTheDocument();
    expect(screen.getAllByText("coding_agent.py").length).toBeGreaterThan(0);
    expect(screen.getByText(/ignored 1 generated file/i)).toBeInTheDocument();
    expect(screen.queryByText(/__pycache__/i)).not.toBeInTheDocument();
    expect(screen.getAllByText(/def _build_forward_instruction/i).length).toBeGreaterThan(0);
  });

  it("opens reconstructed source from the node detail drawer", async () => {
    render(<App />);

    await waitFor(() => expect(screen.getByText(/blue-anvil/i)).toBeInTheDocument());
    fireEvent.click(screen.getByText(/blue-anvil/i));
    fireEvent.click(screen.getByRole("button", { name: "Open best node" }));

    await waitFor(() => expect(screen.getByRole("heading", { name: "Node Detail" })).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /Open source/i }));

    await waitFor(() => expect(screen.getByText(/Reconstructed Source/i)).toBeInTheDocument());
    expect(window.location.search).toContain("tab=files");
    expect(window.location.search).toContain("fileNode=commit_best");
    expect(window.location.search).toContain("filePath=coding_agent.py");
  });

  it("opens a run file browser for reconstructed node source and deep-links the selected file", async () => {
    render(<App />);

    await waitFor(() => expect(screen.getByText(/blue-anvil/i)).toBeInTheDocument());
    fireEvent.click(screen.getByText(/blue-anvil/i));
    fireEvent.click(screen.getByRole("tab", { name: "Files" }));
    await waitFor(() => expect(screen.getByRole("button", { name: /coding_agent.py/i })).toBeInTheDocument());
    fireEvent.click(screen.getByRole("button", { name: /coding_agent.py/i }));

    await waitFor(() => expect(screen.getByText(/return 'patched'/i)).toBeInTheDocument());
    expect(screen.getByText(/Reconstructed Source/i)).toBeInTheDocument();
    expect(screen.getAllByText(/commit_best/i).length).toBeGreaterThan(0);
    expect(window.location.search).toContain("tab=files");
    expect(window.location.search).toContain("fileNode=commit_best");
    expect(window.location.search).toContain("filePath=coding_agent.py");
  });
});
