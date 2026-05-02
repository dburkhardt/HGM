import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";

import { api, confidenceLabel } from "../api";
import type { SelectedNode } from "../App";

export function NodeDrawer({ selected, onClose }: { selected: SelectedNode | null; onClose: () => void }) {
  const detail = useQuery({
    queryKey: ["node", selected?.runId, selected?.commitId],
    queryFn: () => api.node(selected!.runId, selected!.commitId),
    enabled: Boolean(selected)
  });

  if (!selected) return null;
  const node = detail.data;
  return (
    <aside className="drawer">
      <div className="drawer-header">
        <div>
          <h2>Node Detail</h2>
          <p>{selected.commitId}</p>
        </div>
        <button type="button" className="icon-button" onClick={onClose} title="Close">
          <X size={18} />
        </button>
      </div>
      {detail.isLoading && <div className="empty-state">Loading node evidence...</div>}
      {node && (
        <div className="drawer-body">
          <div className="metric-row">
            <span>Score</span>
            <strong>{node.mean_utility?.toFixed(3) ?? "n/a"}</strong>
          </div>
          <div className="metric-row">
            <span>Confidence</span>
            <strong>{confidenceLabel(node.num_evals)}</strong>
          </div>
          <div className="metric-row">
            <span>Eval count</span>
            <strong>{node.num_evals}</strong>
          </div>
          <div className="metric-row">
            <span>Parent</span>
            <strong>{node.parent_id ?? "root"}</strong>
          </div>
          <h3>Patch Summary</h3>
          {node.diff.available ? (
            <>
              <p>
                {node.diff.files_changed.length} files, +{node.diff.additions} / -{node.diff.deletions}
              </p>
              <ul className="file-list">
                {node.diff.files_changed.map((file) => (
                  <li key={file}>{file}</li>
                ))}
              </ul>
              <pre className="diff-preview">{node.diff.raw?.slice(0, 5000)}</pre>
            </>
          ) : (
            <div className="empty-state">No patch diff found for this node.</div>
          )}
        </div>
      )}
    </aside>
  );
}

