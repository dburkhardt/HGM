import { useEffect } from "react";
import { Background, Controls, ReactFlow, useReactFlow, type Edge, type Node } from "@xyflow/react";
import "@xyflow/react/dist/style.css";

import type { SelectedNode } from "../App";
import type { LineageGraph, LineageNode } from "../types";

const DEPTH_GAP = 210;
const ROW_GAP = 96;
const CANVAS_PADDING = 80;

function lineageNodeLabel(node: LineageNode): string {
  return `${node.id}: ${node.mean_utility?.toFixed(3) ?? "n/a"} (${node.num_evals})`;
}

function lineageNodeClassName(node: LineageNode): string {
  return `flow-node ${node.selected_best ? "selected" : ""} ${node.low_confidence ? "low" : ""}`;
}

export function buildLineageLayout(graph?: LineageGraph): Node[] {
  if (!graph) return [];

  const nodesById = new Map(graph.nodes.map((node) => [node.id, node]));
  const childrenByParent = new Map<number, LineageNode[]>();
  for (const node of graph.nodes) {
    if (node.parent_id === null || !nodesById.has(node.parent_id)) continue;
    childrenByParent.set(node.parent_id, [...(childrenByParent.get(node.parent_id) ?? []), node]);
  }

  for (const children of childrenByParent.values()) {
    children.sort((left, right) => left.id - right.id);
  }

  const roots = graph.nodes
    .filter((node) => node.parent_id === null || !nodesById.has(node.parent_id))
    .sort((left, right) => left.id - right.id);
  const positions = new Map<number, { x: number; y: number }>();
  const visiting = new Set<number>();
  let nextLeafRow = 0;

  function place(node: LineageNode, depth: number): number {
    const existing = positions.get(node.id);
    if (existing) return (existing.y - CANVAS_PADDING) / ROW_GAP;

    if (visiting.has(node.id)) {
      const cycleRow = nextLeafRow;
      nextLeafRow += 1;
      positions.set(node.id, { x: depth * DEPTH_GAP + CANVAS_PADDING, y: cycleRow * ROW_GAP + CANVAS_PADDING });
      return cycleRow;
    }

    visiting.add(node.id);
    const children = childrenByParent.get(node.id) ?? [];
    const row =
      children.length === 0
        ? nextLeafRow++
        : children.map((child) => place(child, depth + 1)).reduce((sum, item) => sum + item, 0) / children.length;
    visiting.delete(node.id);

    positions.set(node.id, { x: depth * DEPTH_GAP + CANVAS_PADDING, y: row * ROW_GAP + CANVAS_PADDING });
    return row;
  }

  for (const root of roots) place(root, 0);
  for (const node of graph.nodes) {
    if (!positions.has(node.id)) place(node, 0);
  }

  return graph.nodes.map((node) => ({
    id: String(node.id),
    position: positions.get(node.id) ?? { x: 0, y: 0 },
    data: { label: lineageNodeLabel(node) },
    className: lineageNodeClassName(node)
  }));
}

export function buildLineageEdges(graph?: LineageGraph): Edge[] {
  if (!graph) return [];
  const nodeIds = new Set(graph.nodes.map((node) => node.id));
  return graph.edges
    .filter((edge) => nodeIds.has(edge.source) && nodeIds.has(edge.target))
    .map((edge) => ({
      id: `${edge.source}-${edge.target}`,
      source: String(edge.source),
      target: String(edge.target)
    }));
}

function LineageAutoFit({ edgeCount, nodeCount }: { edgeCount: number; nodeCount: number }) {
  const { fitView, getViewport, setViewport } = useReactFlow();

  useEffect(() => {
    if (nodeCount === 0) return;
    let measurementFrame = 0;
    const fitFrame = window.requestAnimationFrame(() => {
      fitView({ padding: 0.22, duration: 0 });
      measurementFrame = window.requestAnimationFrame(() => {
        const flowWrap = document.querySelector(".flow-wrap");
        const nodeElements = [...document.querySelectorAll(".flow-wrap .react-flow__node")];
        const flowBox = flowWrap?.getBoundingClientRect();
        if (!flowBox || nodeElements.length === 0) return;

        const nodeBoxes = nodeElements.map((node) => node.getBoundingClientRect());
        const minTop = Math.min(...nodeBoxes.map((box) => box.top));
        const minLeft = Math.min(...nodeBoxes.map((box) => box.left));
        const maxBottom = Math.max(...nodeBoxes.map((box) => box.bottom));
        const maxRight = Math.max(...nodeBoxes.map((box) => box.right));
        const margin = 24;
        const viewport = getViewport();
        const minFlowX = (minLeft - flowBox.left - viewport.x) / viewport.zoom;
        const maxFlowX = (maxRight - flowBox.left - viewport.x) / viewport.zoom;
        const minFlowY = (minTop - flowBox.top - viewport.y) / viewport.zoom;
        const maxFlowY = (maxBottom - flowBox.top - viewport.y) / viewport.zoom;
        const contentWidth = Math.max(1, maxFlowX - minFlowX);
        const contentHeight = Math.max(1, maxFlowY - minFlowY);
        const nextZoom = Math.min(
          (flowBox.width - margin * 2) / contentWidth,
          (flowBox.height - margin * 2) / contentHeight,
          1
        );
        const nextX = (flowBox.width - contentWidth * nextZoom) / 2 - minFlowX * nextZoom;
        const nextY = (flowBox.height - contentHeight * nextZoom) / 2 - minFlowY * nextZoom;

        setViewport({ x: nextX, y: nextY, zoom: nextZoom });
      });
    });
    return () => {
      window.cancelAnimationFrame(fitFrame);
      window.cancelAnimationFrame(measurementFrame);
    };
  }, [edgeCount, fitView, getViewport, nodeCount, setViewport]);

  return null;
}

export function LineagePage({
  runs,
  graph,
  selectedRunId,
  onRunChange,
  onSelectNode
}: {
  runs: string[];
  graph?: LineageGraph;
  selectedRunId: string;
  onRunChange: (runId: string) => void;
  onSelectNode: (node: SelectedNode) => void;
}) {
  const nodes = buildLineageLayout(graph);
  const edges = buildLineageEdges(graph);
  const visibleRuns = selectedRunId && !runs.includes(selectedRunId) ? [selectedRunId, ...runs] : runs;

  return (
    <div className="page-stack">
      <section className="panel">
        <div className="panel-heading lineage-heading">
          <div>
            <h2>Lineage</h2>
            <p className="muted lineage-run-label">{selectedRunId || "No run selected"}</p>
          </div>
          <div className="lineage-controls">
            <label htmlFor="lineage-run-select">Run</label>
            <select
              className="run-select"
              disabled={visibleRuns.length === 0}
              id="lineage-run-select"
              onChange={(event) => onRunChange(event.target.value)}
              value={selectedRunId}
            >
              {visibleRuns.map((runId) => (
                <option key={runId} value={runId}>
                  {runId}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="flow-wrap">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            fitView
            fitViewOptions={{ padding: 0.18 }}
            onNodeClick={(_, node) => {
              const raw = graph?.nodes.find((candidate) => String(candidate.id) === node.id);
              if (graph && raw) onSelectNode({ runId: graph.run_id, commitId: raw.commit_id });
            }}
          >
            <LineageAutoFit edgeCount={edges.length} nodeCount={nodes.length} />
            <Background />
            <Controls />
          </ReactFlow>
        </div>
      </section>
    </div>
  );
}
