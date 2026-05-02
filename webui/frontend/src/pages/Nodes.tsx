import type { SelectedNode } from "../App";
import type { LineageGraph } from "../types";

export function NodesPage({
  graphs,
  onSelectNode,
  selectedBest
}: {
  graphs: LineageGraph[];
  onSelectNode: (node: SelectedNode) => void;
  selectedBest?: string | null;
}) {
  const nodes = graphs.flatMap((graph) =>
    graph.nodes.map((node) => ({ ...node, run_id: graph.run_id, stage_label: graph.stage_label }))
  );
  return (
    <section className="panel">
      <div className="panel-heading">
        <h2>Nodes</h2>
        <span>Search and inspect generated agents</span>
      </div>
      <div className="table">
        <div className="table-row header">
          <span>Node</span>
          <span>Stage</span>
          <span>Score</span>
          <span>Evals</span>
          <span>Confidence</span>
        </div>
        {nodes.map((node) => (
          <button
            className="table-row"
            key={`${node.run_id}:${node.commit_id}`}
            type="button"
            onClick={() => onSelectNode({ runId: node.run_id, commitId: node.commit_id })}
          >
            <span>
              {node.commit_id}
              {node.commit_id === selectedBest ? <em> selected</em> : null}
            </span>
            <span>{node.stage_label}</span>
            <span>{node.mean_utility?.toFixed(3) ?? "n/a"}</span>
            <span>{node.num_evals}</span>
            <span>{node.low_confidence ? "low" : "higher"}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

