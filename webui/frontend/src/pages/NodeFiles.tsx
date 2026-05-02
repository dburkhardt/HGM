import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, FileCode2, GitBranch, TriangleAlert } from "lucide-react";
import { useEffect, useMemo } from "react";

import { api } from "../api";
import type { LineageGraph, LineageNode, NodeSourceFile } from "../types";

function scoreLabel(score: number | null): string {
  return score === null ? "n/a" : score.toFixed(3);
}

function preferredFile(files: NodeSourceFile[]): string | null {
  return (
    files.find((file) => file.path === "coding_agent.py")?.path ??
    files.find((file) => file.path.endsWith("/coding_agent.py"))?.path ??
    files.find((file) => file.path.endsWith(".py"))?.path ??
    files[0]?.path ??
    null
  );
}

function sortFiles(files: NodeSourceFile[]): NodeSourceFile[] {
  return [...files].sort((left, right) => {
    const leftRank = left.path.endsWith(".py") ? 0 : 1;
    const rightRank = right.path.endsWith(".py") ? 0 : 1;
    return leftRank - rightRank || left.path.localeCompare(right.path);
  });
}

function nodeLabel(node: LineageNode): string {
  const badges = [];
  if (node.selected_best) badges.push("best");
  if (node.low_confidence) badges.push("low confidence");
  return `${node.id} ${node.commit_id}${badges.length ? ` ${badges.join(" ")}` : ""}`;
}

export function NodeFilesBrowser({
  graph,
  bestCommitId,
  selectedCommitId,
  selectedPath,
  onSelectNode,
  onSelectPath
}: {
  graph?: LineageGraph;
  bestCommitId: string | null;
  selectedCommitId: string | null;
  selectedPath: string | null;
  onSelectNode: (commitId: string) => void;
  onSelectPath: (path: string) => void;
}) {
  const nodes = graph?.nodes ?? [];
  const defaultCommitId = selectedCommitId ?? bestCommitId ?? nodes[0]?.commit_id ?? null;

  useEffect(() => {
    if (!selectedCommitId && defaultCommitId) onSelectNode(defaultCommitId);
  }, [defaultCommitId, onSelectNode, selectedCommitId]);

  const source = useQuery({
    queryKey: ["nodeSource", graph?.run_id, defaultCommitId],
    queryFn: () => api.nodeSource(graph!.run_id, defaultCommitId!),
    enabled: Boolean(graph?.run_id && defaultCommitId)
  });

  const sortedFiles = useMemo(() => sortFiles(source.data?.files ?? []), [source.data?.files]);
  const defaultPath = selectedPath ?? preferredFile(sortedFiles);

  useEffect(() => {
    if (!selectedPath && defaultPath) onSelectPath(defaultPath);
  }, [defaultPath, onSelectPath, selectedPath]);

  const content = useQuery({
    queryKey: ["nodeSourceFile", graph?.run_id, defaultCommitId, defaultPath],
    queryFn: () => api.nodeSourceFile(graph!.run_id, defaultCommitId!, defaultPath!),
    enabled: Boolean(graph?.run_id && defaultCommitId && defaultPath)
  });

  if (!graph) {
    return <div className="empty-state">Lineage is not available for this run.</div>;
  }

  return (
    <section className="panel node-files-panel">
      <div className="panel-heading">
        <div>
          <h2>Reconstructed Source</h2>
          <p className="muted">Browse the source tree produced by each HGM node patch.</p>
        </div>
        {source.data?.applied ? (
          <span className="status-pill success">
            <CheckCircle2 size={14} /> patch applied
          </span>
        ) : source.data ? (
          <span className="status-pill warning">
            <TriangleAlert size={14} /> patch issue
          </span>
        ) : null}
      </div>

      <div className="node-file-browser">
        <div className="node-file-column">
          <h3>Nodes</h3>
          <div className="node-file-list">
            {nodes.map((node) => (
              <button
                aria-label={`Open source for node ${nodeLabel(node)}`}
                className={`node-file-row ${node.commit_id === defaultCommitId ? "active" : ""}`}
                key={node.id}
                type="button"
                onClick={() => onSelectNode(node.commit_id)}
              >
                <GitBranch size={15} />
                <span>
                  <strong>{node.id}</strong>
                  <em>{node.commit_id}</em>
                </span>
                <span>{scoreLabel(node.mean_utility)}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="node-file-column">
          <h3>Files</h3>
          {source.isLoading ? <div className="empty-state compact">Loading source files...</div> : null}
          {source.data?.error ? <div className="empty-state compact">{source.data.error}</div> : null}
          <div className="source-browser-files">
            {sortedFiles.map((file) => (
              <button
                className={`source-file-row ${file.path === defaultPath ? "active" : ""}`}
                key={file.path}
                type="button"
                onClick={() => onSelectPath(file.path)}
              >
                <FileCode2 size={15} />
                <span>{file.path}</span>
                <em>{file.size_bytes.toLocaleString()} bytes</em>
              </button>
            ))}
          </div>
        </div>

        <div className="source-preview-column">
          <div className="source-preview-header">
            <div>
              <h3>{defaultPath ?? "No file selected"}</h3>
              <p className="muted">{defaultCommitId}</p>
            </div>
            {content.data?.language ? <span>{content.data.language}</span> : null}
          </div>
          {content.isLoading ? <div className="empty-state">Loading file...</div> : null}
          {content.data?.kind === "binary" ? <div className="empty-state">Binary file preview is not available.</div> : null}
          {content.data?.kind === "large" ? <div className="empty-state">Large file preview is truncated or unavailable.</div> : null}
          {content.data?.content ? <pre className="source-code-preview">{content.data.content}</pre> : null}
        </div>
      </div>
    </section>
  );
}
