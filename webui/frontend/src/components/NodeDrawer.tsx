import { useQuery } from "@tanstack/react-query";
import { FileCode2, GitBranch, X } from "lucide-react";

import { api, confidenceLabel } from "../api";
import type { SelectedNode } from "../App";
import type { DiffSummary, LineageGraph, LineageNode } from "../types";

interface ParsedDiffFile {
  file: string;
  additions: number;
  deletions: number;
  hunks: string[];
  raw: string;
  generated: boolean;
}

function isGeneratedFile(file: string): boolean {
  return (
    file.includes("__pycache__/") ||
    file.endsWith(".pyc") ||
    file.endsWith(".pyo") ||
    file.endsWith(".egg-info") ||
    file.includes("/.pytest_cache/") ||
    file.includes("/node_modules/")
  );
}

function parseDiff(diff: DiffSummary): ParsedDiffFile[] {
  if (!diff.raw) return [];
  const chunks = diff.raw.split(/^diff --git /m).filter(Boolean);
  return chunks.map((chunk) => {
    const lines = chunk.split("\n");
    const header = lines[0] ?? "";
    const file = header.split(" ")[0]?.replace(/^a\//, "") || "unknown";
    return {
      file,
      additions: lines.filter((line) => line.startsWith("+") && !line.startsWith("+++")).length,
      deletions: lines.filter((line) => line.startsWith("-") && !line.startsWith("---")).length,
      hunks: lines.filter((line) => line.startsWith("@@")).map((line) => line.replace(/^@@[^@]*@@\s*/, "").trim()),
      raw: `diff --git ${chunk}`.trim(),
      generated: isGeneratedFile(file)
    };
  });
}

function primaryDiffFile(diff: DiffSummary): ParsedDiffFile | null {
  const sourceFiles = parseDiff(diff).filter((file) => !file.generated);
  if (sourceFiles.length === 0) return null;
  return [...sourceFiles].sort((left, right) => right.additions + right.deletions - (left.additions + left.deletions))[0];
}

function changeSummary(file: ParsedDiffFile | null): string {
  if (!file) return "No source-code changes found in this patch.";
  const notableAdds = file.raw
    .split("\n")
    .filter((line) => /^\+\s*(from\s+\S+\s+import|import|class|def)\b/.test(line))
    .map((line) => line.slice(1).trim())
    .slice(0, 4);
  const summary = notableAdds.length > 0 ? ` Key additions: ${notableAdds.join("; ")}.` : "";
  return `${file.file} has the largest source change (+${file.additions} / -${file.deletions}).${summary}`;
}

function resolveNodeById(graph: LineageGraph | undefined, nodeId: number | null | undefined): LineageNode | null {
  if (nodeId === null || nodeId === undefined) return null;
  return graph?.nodes.find((node) => node.id === nodeId) ?? null;
}

export function NodeDrawer({
  lineage,
  selected,
  onClose,
  onSelectNode,
  onOpenSource
}: {
  lineage?: LineageGraph;
  selected: SelectedNode | null;
  onClose: () => void;
  onSelectNode: (node: SelectedNode) => void;
  onOpenSource: (node: SelectedNode, path: string | null) => void;
}) {
  const detail = useQuery({
    queryKey: ["node", selected?.runId, selected?.commitId],
    queryFn: () => api.node(selected!.runId, selected!.commitId),
    enabled: Boolean(selected)
  });

  if (!selected) return null;
  const node = detail.data;
  const parentNode = resolveNodeById(lineage, node?.parent_id);
  const childNodes = (node?.children ?? []).map((childId) => resolveNodeById(lineage, childId)).filter(Boolean) as LineageNode[];
  const parsedFiles = node ? parseDiff(node.diff) : [];
  const sourceFiles = parsedFiles.filter((file) => !file.generated);
  const sourceAdditions = sourceFiles.reduce((sum, file) => sum + file.additions, 0);
  const sourceDeletions = sourceFiles.reduce((sum, file) => sum + file.deletions, 0);
  const generatedCount = parsedFiles.length - sourceFiles.length;
  const primaryFile = node ? primaryDiffFile(node.diff) : null;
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
          <div className="node-metric-grid">
            <div className="node-metric-card">
              <span>Score</span>
              <strong>{node.mean_utility?.toFixed(3) ?? "n/a"}</strong>
              <p>Mean utility from archived task evaluations. Higher is better.</p>
            </div>
            <div className="node-metric-card">
              <span>Confidence</span>
              <strong>{confidenceLabel(node.num_evals)}</strong>
              <p>
                {node.num_evals < 10
                  ? "Low confidence: fewer than 10 task evaluations, so treat this score as directional."
                  : "Higher confidence: 10 or more task evaluations contributed to this score."}
              </p>
            </div>
            <div className="node-metric-card">
              <span>Eval count</span>
              <strong>{node.num_evals}</strong>
              <p>Number of task evaluations that contributed to this node score.</p>
            </div>
          </div>

          <div className="node-relation-grid">
            <div>
              <h3>Parent</h3>
              {parentNode ? (
                <button
                  className="relation-button"
                  type="button"
                  onClick={() => onSelectNode({ runId: node.run_id, commitId: parentNode.commit_id })}
                >
                  <GitBranch size={15} /> Parent {parentNode.id} {parentNode.commit_id}
                </button>
              ) : (
                <div className="empty-state compact">
                  {node.parent_id === null || node.parent_id === 0 ? "Run root" : "Parent metadata not found."}
                </div>
              )}
            </div>
            <div>
              <h3>Children</h3>
              {childNodes.length > 0 ? (
                <div className="relation-list">
                  {childNodes.map((child) => (
                    <button
                      className="relation-button"
                      key={child.id}
                      type="button"
                      onClick={() => onSelectNode({ runId: node.run_id, commitId: child.commit_id })}
                    >
                      <GitBranch size={15} /> Child {child.id} {child.commit_id}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="empty-state compact">No children recorded.</div>
              )}
            </div>
          </div>

          <h3>Patch Summary</h3>
          {node.diff.available ? (
            <>
              <div className="patch-summary-card">
                <strong>Biggest change</strong>
                <p>{changeSummary(primaryFile)}</p>
                <p>
                  {sourceFiles.length} source files, +{sourceAdditions} / -{sourceDeletions}
                  {generatedCount > 0 ? `; ignored ${generatedCount} generated file${generatedCount === 1 ? "" : "s"}.` : "."}
                </p>
                <button
                  className="link-button"
                  type="button"
                  onClick={() => onOpenSource({ runId: node.run_id, commitId: node.commit_id }, primaryFile?.file ?? null)}
                >
                  <FileCode2 size={16} /> Open source
                </button>
              </div>
              {sourceFiles.length > 0 ? (
                <div className="source-file-list">
                  {sourceFiles.map((file) => (
                    <span key={file.file}>
                      {file.file} <em>+{file.additions} / -{file.deletions}</em>
                    </span>
                  ))}
                </div>
              ) : null}
              {primaryFile ? (
                <>
                  <h3>Code Diff</h3>
                  <div className="code-file-heading">{primaryFile.file}</div>
                  <pre className="diff-preview">{primaryFile.raw.slice(0, 8000)}</pre>
                </>
              ) : null}
            </>
          ) : (
            <div className="empty-state">No patch diff found for this node.</div>
          )}
        </div>
      )}
    </aside>
  );
}
