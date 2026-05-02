import { describe, expect, it } from "vitest";
import { MarkerType, Position } from "@xyflow/react";

import { buildLineageEdges, buildLineageLayout } from "./Lineage";
import type { LineageGraph } from "../types";

describe("lineage layout", () => {
  it("places children to the right of parents and centers parents over descendants", () => {
    const graph: LineageGraph = {
      run_id: "run_a",
      stage_label: "trend_a",
      n_task_evals: 4,
      nodes: [
        {
          id: 1,
          parent_id: null,
          commit_id: "root",
          mean_utility: 0.2,
          num_evals: 2,
          low_confidence: true,
          selected_best: false,
          robust_candidate: false,
          source: "archive"
        },
        {
          id: 2,
          parent_id: 1,
          commit_id: "left",
          mean_utility: 0.4,
          num_evals: 3,
          low_confidence: true,
          selected_best: false,
          robust_candidate: false,
          source: "archive"
        },
        {
          id: 3,
          parent_id: 1,
          commit_id: "right",
          mean_utility: 0.6,
          num_evals: 3,
          low_confidence: true,
          selected_best: true,
          robust_candidate: false,
          source: "archive"
        },
        {
          id: 4,
          parent_id: 2,
          commit_id: "left-child",
          mean_utility: 0.7,
          num_evals: 4,
          low_confidence: false,
          selected_best: false,
          robust_candidate: false,
          source: "archive"
        }
      ],
      edges: [
        { source: 1, target: 2 },
        { source: 1, target: 3 },
        { source: 2, target: 4 }
      ]
    };

    const layout = new Map(buildLineageLayout(graph).map((node) => [node.id, node.position]));

    expect(layout.get("2")!.x).toBeGreaterThan(layout.get("1")!.x);
    expect(layout.get("3")!.x).toBeGreaterThan(layout.get("1")!.x);
    expect(layout.get("4")!.x).toBeGreaterThan(layout.get("2")!.x);
    expect(layout.get("1")!.y).toBe((layout.get("2")!.y + layout.get("3")!.y) / 2);
    expect(Math.min(...[...layout.values()].map((position) => position.x))).toBeGreaterThanOrEqual(80);
    expect(Math.min(...[...layout.values()].map((position) => position.y))).toBeGreaterThanOrEqual(80);
  });

  it("renders a synthetic run root for archived parent zero edges", () => {
    const graph: LineageGraph = {
      run_id: "run_a",
      stage_label: "trend_a",
      n_task_evals: 2,
      nodes: [
        {
          id: 1,
          parent_id: 0,
          commit_id: "root",
          mean_utility: 0.2,
          num_evals: 2,
          low_confidence: true,
          selected_best: false,
          robust_candidate: false,
          source: "archive"
        },
        {
          id: 2,
          parent_id: 1,
          commit_id: "child",
          mean_utility: 0.4,
          num_evals: 3,
          low_confidence: true,
          selected_best: false,
          robust_candidate: false,
          source: "archive"
        }
      ],
      edges: [
        { source: 0, target: 1 },
        { source: 1, target: 2 }
      ]
    };

    const layout = new Map(buildLineageLayout(graph).map((node) => [node.id, node]));

    expect(layout.get("run-root")?.data.label).toBe("Run root");
    expect(layout.get("1")!.position.x).toBeGreaterThan(layout.get("run-root")!.position.x);
    expect(layout.get("2")!.position.x).toBeGreaterThan(layout.get("1")!.position.x);
    expect(layout.get("run-root")?.sourcePosition).toBe(Position.Right);
    expect(layout.get("1")?.targetPosition).toBe(Position.Left);
    expect(layout.get("1")?.sourcePosition).toBe(Position.Right);
    expect(layout.get("2")?.targetPosition).toBe(Position.Left);
    expect(buildLineageEdges(graph)).toEqual([
      {
        id: "run-root-1",
        markerEnd: { color: "#12b76a", height: 16, type: MarkerType.ArrowClosed, width: 16 },
        source: "run-root",
        style: { stroke: "#12b76a", strokeWidth: 2 },
        target: "1",
        type: "smoothstep"
      },
      {
        id: "1-2",
        markerEnd: { color: "#475467", height: 16, type: MarkerType.ArrowClosed, width: 16 },
        source: "1",
        style: { stroke: "#475467", strokeWidth: 2 },
        target: "2",
        type: "smoothstep"
      }
    ]);
  });
});
