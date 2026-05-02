import { describe, expect, it } from "vitest";

import { aggregateDisplayName, buildPerformanceSeries, stageCompletionLabel } from "./api";
import type { PerformancePoint, StageSummary } from "./types";

describe("API transforms", () => {
  it("builds a best-score series from performance points", () => {
    const points: PerformancePoint[] = [
      {
        run_id: "run_trend_a",
        stage_label: "trend_a",
        checkpoint_index: 0,
        n_task_evals: 10,
        node_count: 2,
        total_node_evals: 10,
        best_commit_id: "abc",
        best_parent_id: 0,
        best_mean_utility: 0.25,
        best_num_evals: 4,
        low_confidence: true,
        partial_stage: false
      }
    ];

    expect(buildPerformanceSeries(points)).toEqual([
      {
        name: "trend_a",
        value: [10, 0.25],
        commitId: "abc",
        lowConfidence: true,
        partialStage: false
      }
    ]);
  });

  it("offsets stage-local evals onto a cumulative run ladder", () => {
    const stages: StageSummary[] = [
      {
        label: "smoke",
        run_id: "run_smoke",
        description: "Smoke",
        seed: 42,
        planned_evals: 20,
        actual_evals: 20,
        max_workers: 8,
        started_at: null,
        returncode: 0,
        command: [],
        output_dir: null,
        caveats: []
      },
      {
        label: "trend_a",
        run_id: "run_trend_a",
        description: "Trend A",
        seed: 42,
        planned_evals: 150,
        actual_evals: 150,
        max_workers: 12,
        started_at: null,
        returncode: 0,
        command: [],
        output_dir: null,
        caveats: []
      }
    ];
    const points: PerformancePoint[] = [
      {
        run_id: "run_smoke",
        stage_label: "smoke",
        checkpoint_index: 0,
        n_task_evals: 10,
        node_count: 2,
        total_node_evals: 10,
        best_commit_id: "smoke_node",
        best_parent_id: 0,
        best_mean_utility: 0.2,
        best_num_evals: 4,
        low_confidence: true,
        partial_stage: false
      },
      {
        run_id: "run_trend_a",
        stage_label: "trend_a",
        checkpoint_index: 0,
        n_task_evals: 10,
        node_count: 2,
        total_node_evals: 10,
        best_commit_id: "trend_node",
        best_parent_id: 0,
        best_mean_utility: 0.3,
        best_num_evals: 4,
        low_confidence: true,
        partial_stage: false
      }
    ];

    expect(buildPerformanceSeries(points, stages).map((point) => point.value[0])).toEqual([10, 30]);
  });

  it("labels partial and complete stages", () => {
    const complete: StageSummary = {
      label: "trend_b",
      run_id: "run_trend_b",
      description: "Full run",
      seed: 43,
      planned_evals: 250,
      actual_evals: 250,
      max_workers: 12,
      started_at: null,
      returncode: 0,
      command: [],
      output_dir: null,
      caveats: []
    };
    const partial = { ...complete, label: "trend_c", actual_evals: 33 };

    expect(stageCompletionLabel(complete)).toBe("250/250 evals");
    expect(stageCompletionLabel(partial)).toBe("33/250 evals (partial)");
  });

  it("formats registry group labels", () => {
    expect(aggregateDisplayName("initial test with nemotron")).toBe("Initial Test With Nemotron");
  });
});
