import { Background, Controls, ReactFlow, type Edge, type Node } from "@xyflow/react";
import "@xyflow/react/dist/style.css";

import type { SelectedNode } from "../App";
import type { LineageGraph } from "../types";

export function LineagePage({
  runs,
  graph,
  onSelectNode
}: {
  runs: string[];
  graph?: LineageGraph;
  onSelectNode: (node: SelectedNode) => void;
}) {
  const nodes: Node[] =
    graph?.nodes.map((node, index) => ({
      id: String(node.id),
      position: { x: (index % 7) * 150, y: Math.floor(index / 7) * 110 },
      data: {
        label: `${node.id}: ${node.mean_utility?.toFixed(3) ?? "n/a"} (${node.num_evals})`
      },
      className: `flow-node ${node.selected_best ? "selected" : ""} ${node.low_confidence ? "low" : ""}`
    })) ?? [];
  const edges: Edge[] =
    graph?.edges.map((edge) => ({
      id: `${edge.source}-${edge.target}`,
      source: String(edge.source),
      target: String(edge.target)
    })) ?? [];

  return (
    <div className="page-stack">
      <section className="panel">
        <div className="panel-heading">
          <h2>Lineage</h2>
          <span>{runs.length} archived runs</span>
        </div>
        <div className="flow-wrap">
          <ReactFlow
            nodes={nodes}
            edges={edges}
            fitView
            onNodeClick={(_, node) => {
              const raw = graph?.nodes.find((candidate) => String(candidate.id) === node.id);
              if (graph && raw) onSelectNode({ runId: graph.run_id, commitId: raw.commit_id });
            }}
          >
            <Background />
            <Controls />
          </ReactFlow>
        </div>
      </section>
    </div>
  );
}

