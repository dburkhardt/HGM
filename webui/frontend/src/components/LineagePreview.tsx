import type { LineageGraph } from "../types";
import type { SelectedNode } from "../App";

export function LineagePreview({
  graph,
  onSelectNode
}: {
  graph?: LineageGraph;
  onSelectNode: (node: SelectedNode) => void;
}) {
  const nodes = graph?.nodes ?? [];
  const topNodes = [...nodes]
    .filter((node) => node.mean_utility !== null)
    .sort((a, b) => (b.mean_utility ?? -1) - (a.mean_utility ?? -1))
    .slice(0, 8);
  return (
    <section className="panel lineage-preview">
      <div className="panel-heading">
        <h2>HGM Lineage Preview</h2>
        <span>Selected, robust, and low-confidence branches</span>
      </div>
      <div className="mini-tree">
        {topNodes.map((node) => (
          <button
            className={`mini-node ${node.selected_best ? "selected" : ""} ${node.low_confidence ? "low" : ""}`}
            key={node.commit_id}
            type="button"
            onClick={() => graph && onSelectNode({ runId: graph.run_id, commitId: node.commit_id })}
            title={node.commit_id}
          >
            <span>{node.id}</span>
            <strong>{node.mean_utility?.toFixed(3)}</strong>
            <em>{node.num_evals} evals</em>
          </button>
        ))}
      </div>
    </section>
  );
}

