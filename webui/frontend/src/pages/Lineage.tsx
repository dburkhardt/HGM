import { useEffect } from "react";
import { Background, Controls, MarkerType, Position, ReactFlow, useReactFlow, type Edge, type Node } from "@xyflow/react";
import "@xyflow/react/dist/style.css";

import type { SelectedNode } from "../App";
import type { LineageGraph, LineageNode } from "../types";

const DEPTH_GAP = 210;
const ROW_GAP = 96;
const CANVAS_PADDING = 80;
const SYNTHETIC_ROOT_ID = "run-root";
const ROOT_EDGE_COLOR = "#12b76a";
const CHILD_EDGE_COLOR = "#475467";

function lineageNodeLabel(node: LineageNode): string {
  return `${node.id}: ${node.mean_utility?.toFixed(3) ?? "n/a"} (${node.num_evals})`;
}

function lineageNodeClassName(node: LineageNode): string {
  return `flow-node ${node.selected_best ? "selected" : ""} ${node.low_confidence ? "low" : ""}`;
}

function needsSyntheticRoot(graph: LineageGraph): boolean {
  const nodeIds = new Set(graph.nodes.map((node) => node.id));
  return (
    graph.nodes.some((node) => node.parent_id !== null && !nodeIds.has(node.parent_id)) ||
    graph.edges.some((edge) => !nodeIds.has(edge.source) && nodeIds.has(edge.target))
  );
}

export function buildLineageLayout(graph?: LineageGraph): Node[] {
  if (!graph) return [];

  const nodesById = new Map(graph.nodes.map((node) => [node.id, node]));
  const includeSyntheticRoot = needsSyntheticRoot(graph);
  const items = new Map<string, { className: string; label: string }>();
  const childrenByParent = new Map<string, string[]>();

  if (includeSyntheticRoot) {
    items.set(SYNTHETIC_ROOT_ID, { className: "flow-node root", label: "Run root" });
  }

  for (const node of graph.nodes) {
    const id = String(node.id);
    items.set(id, { className: lineageNodeClassName(node), label: lineageNodeLabel(node) });
    if (node.parent_id === null) continue;
    const parentId = nodesById.has(node.parent_id) ? String(node.parent_id) : includeSyntheticRoot ? SYNTHETIC_ROOT_ID : null;
    if (!parentId) continue;
    childrenByParent.set(parentId, [...(childrenByParent.get(parentId) ?? []), id]);
  }

  for (const children of childrenByParent.values()) {
    children.sort((left, right) => {
      if (left === SYNTHETIC_ROOT_ID) return -1;
      if (right === SYNTHETIC_ROOT_ID) return 1;
      return Number(left) - Number(right);
    });
  }

  const roots = [
    ...(includeSyntheticRoot ? [SYNTHETIC_ROOT_ID] : []),
    ...graph.nodes
      .filter((node) => node.parent_id === null || (!includeSyntheticRoot && !nodesById.has(node.parent_id)))
      .map((node) => String(node.id))
      .sort((left, right) => Number(left) - Number(right))
  ];
  const positions = new Map<string, { x: number; y: number }>();
  const visiting = new Set<string>();
  let nextLeafRow = 0;

  function place(id: string, depth: number): number {
    const existing = positions.get(id);
    if (existing) return (existing.y - CANVAS_PADDING) / ROW_GAP;

    if (visiting.has(id)) {
      const cycleRow = nextLeafRow;
      nextLeafRow += 1;
      positions.set(id, { x: depth * DEPTH_GAP + CANVAS_PADDING, y: cycleRow * ROW_GAP + CANVAS_PADDING });
      return cycleRow;
    }

    visiting.add(id);
    const children = childrenByParent.get(id) ?? [];
    const row =
      children.length === 0
        ? nextLeafRow++
        : children.map((child) => place(child, depth + 1)).reduce((sum, item) => sum + item, 0) / children.length;
    visiting.delete(id);

    positions.set(id, { x: depth * DEPTH_GAP + CANVAS_PADDING, y: row * ROW_GAP + CANVAS_PADDING });
    return row;
  }

  for (const root of roots) place(root, 0);
  for (const id of items.keys()) {
    if (!positions.has(id)) place(id, 0);
  }

  return [...items.entries()].map(([id, item]) => ({
    id,
    position: positions.get(id) ?? { x: 0, y: 0 },
    data: { label: item.label },
    className: item.className,
    sourcePosition: Position.Right,
    targetPosition: Position.Left
  }));
}

function lineageEdgeStyle(source: string) {
  const color = source === SYNTHETIC_ROOT_ID ? ROOT_EDGE_COLOR : CHILD_EDGE_COLOR;
  return {
    markerEnd: { color, height: 16, type: MarkerType.ArrowClosed, width: 16 },
    style: { stroke: color, strokeWidth: 2 },
    type: "smoothstep" as const
  };
}

export function buildLineageEdges(graph?: LineageGraph): Edge[] {
  if (!graph) return [];
  const nodeIds = new Set(graph.nodes.map((node) => node.id));
  const includeSyntheticRoot = needsSyntheticRoot(graph);
  const seen = new Set<string>();
  const edges: Edge[] = [];

  for (const edge of graph.edges) {
    if (!nodeIds.has(edge.target)) continue;
    const source = nodeIds.has(edge.source) ? String(edge.source) : includeSyntheticRoot ? SYNTHETIC_ROOT_ID : null;
    if (!source) continue;
    const target = String(edge.target);
    const id = `${source}-${target}`;
    if (seen.has(id)) continue;
    seen.add(id);
    edges.push({ id, source, target, ...lineageEdgeStyle(source) });
  }

  return edges;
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
        <LineageGraphView graph={graph} onSelectNode={onSelectNode} />
      </section>
    </div>
  );
}

export function LineageGraphView({
  graph,
  onSelectNode
}: {
  graph?: LineageGraph;
  onSelectNode: (node: SelectedNode) => void;
}) {
  const nodes = buildLineageLayout(graph);
  const edges = buildLineageEdges(graph);

  return (
    <div className="flow-wrap">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        fitView
        fitViewOptions={{ padding: 0.18 }}
        nodesConnectable={false}
        nodesDraggable={false}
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
  );
}
