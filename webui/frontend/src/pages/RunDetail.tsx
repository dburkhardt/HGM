import { ArrowLeft, GitBranch } from "lucide-react";

import type { SelectedNode } from "../App";
import { confidenceLabel } from "../api";
import type { ArchiveFile, FailureEvent, LineageGraph, RegistryRunSummary } from "../types";
import { LineageGraphView } from "./Lineage";

export type RunTab = "summary" | "lineage" | "nodes" | "failures" | "artifacts";

const tabs: { key: RunTab; label: string }[] = [
  { key: "summary", label: "Summary" },
  { key: "lineage", label: "Lineage" },
  { key: "nodes", label: "Nodes" },
  { key: "failures", label: "Failures" },
  { key: "artifacts", label: "Artifacts" }
];

function scoreLabel(score: number | null): string {
  return score === null ? "n/a" : score.toFixed(3);
}

function failureMatchesRun(failure: FailureEvent, graph?: LineageGraph): boolean {
  if (!graph?.stage_label) return true;
  return failure.stage_label === graph.stage_label;
}

export function RunDetailPage({
  run,
  graph,
  failures,
  files,
  tab,
  onBack,
  onSelectNode,
  onTabChange
}: {
  run: RegistryRunSummary | null;
  graph?: LineageGraph;
  failures: FailureEvent[];
  files: ArchiveFile[];
  tab: RunTab;
  onBack: () => void;
  onSelectNode: (node: SelectedNode) => void;
  onTabChange: (tab: RunTab) => void;
}) {
  if (!run) {
    return (
      <div className="page-stack">
        <section className="panel empty-state">Run not found in the registry.</section>
      </div>
    );
  }

  const runFailures = failures.filter((failure) => failureMatchesRun(failure, graph));

  return (
    <div className="page-stack">
      <section className="panel run-detail-page">
        <div className="run-detail-page-header">
          <button aria-label="Back to runs" className="link-button" type="button" onClick={onBack}>
            <ArrowLeft size={16} /> Runs
          </button>
          <div>
            <h2>Run Details</h2>
            <div className="run-title-row">
              <strong>{run.run.codename}</strong>
              <span>{run.run.display_name}</span>
              <span>{run.run.archive_run_id}</span>
            </div>
          </div>
        </div>
        <div className="run-tabs" role="tablist" aria-label="Run views">
          {tabs.map((item) => (
            <button
              aria-selected={tab === item.key}
              className={`tab-button ${tab === item.key ? "active" : ""}`}
              key={item.key}
              onClick={() => onTabChange(item.key)}
              role="tab"
              type="button"
            >
              {item.label}
            </button>
          ))}
        </div>
      </section>

      {tab === "summary" && (
        <section className="panel run-summary-grid">
          <div className="metric-card">
            <span>Score</span>
            <strong>{scoreLabel(run.metrics.best_mean_utility)}</strong>
            <p>{confidenceLabel(run.metrics.best_num_evals)}</p>
          </div>
          <div className="metric-card">
            <span>Evals</span>
            <strong>
              {run.metrics.actual_evals}/{run.metrics.planned_evals ?? run.run.config.planned_evals ?? "n/a"}
            </strong>
            <p>{run.metrics.partial ? "Partial" : "Complete"}</p>
          </div>
          <div className="metric-card">
            <span>Failures</span>
            <strong>{run.metrics.failure_count}</strong>
            <p>{run.metrics.failure_count === 0 ? "No parsed failures" : "Parsed events"}</p>
          </div>
          <div className="metric-card">
            <span>Best node</span>
            <strong>{run.metrics.best_commit_id ?? "n/a"}</strong>
            {run.metrics.best_commit_id ? (
              <button
                className="link-button"
                type="button"
                onClick={() => onSelectNode({ runId: run.run.archive_run_id, commitId: run.metrics.best_commit_id! })}
              >
                <GitBranch size={16} /> Open best node
              </button>
            ) : null}
          </div>
          <div className="run-detail-section">
            <h3>Config</h3>
            <div className="run-detail-list">
              <span>Task subset</span>
              <strong>{run.run.config.task_subset}</strong>
              <span>Seed</span>
              <strong>{run.run.config.seed ?? "n/a"}</strong>
              <span>Workers</span>
              <strong>{run.run.config.max_workers ?? "n/a"}</strong>
              <span>Meta model</span>
              <strong>{run.run.config.self_improve_llm}</strong>
              <span>Worker model</span>
              <strong>{run.run.config.downstream_llm}</strong>
            </div>
          </div>
          <div className="run-detail-section">
            <h3>Notes</h3>
            <p>{run.run.notes || "No notes recorded."}</p>
            <h3>Paths</h3>
            <code className="run-detail-path">{run.run.archive_dir}</code>
            {run.run.output_dir ? <code className="run-detail-path">{run.run.output_dir}</code> : null}
          </div>
        </section>
      )}

      {tab === "lineage" && (
        <section className="panel">
          <div className="panel-heading lineage-heading">
            <div>
              <h2>Lineage</h2>
              <p className="muted lineage-run-label">{run.run.archive_run_id}</p>
            </div>
            <div className="lineage-legend">
              <span className="legend-item root">Run root</span>
              <span className="legend-item selected">Selected best</span>
              <span className="legend-item low">Low confidence</span>
            </div>
          </div>
          <LineageGraphView graph={graph} onSelectNode={onSelectNode} />
        </section>
      )}

      {tab === "nodes" && (
        <section className="panel">
          <div className="panel-heading">
            <h2>Nodes</h2>
            <span>{graph?.nodes.length ?? 0} nodes</span>
          </div>
          <div className="node-list">
            {(graph?.nodes ?? []).map((node) => (
              <button
                className="node-list-row"
                key={node.id}
                onClick={() => onSelectNode({ runId: run.run.archive_run_id, commitId: node.commit_id })}
                type="button"
              >
                <strong>{node.id}</strong>
                <span>{node.commit_id}</span>
                <span>{scoreLabel(node.mean_utility)}</span>
                <span>{node.num_evals} evals</span>
              </button>
            ))}
          </div>
        </section>
      )}

      {tab === "failures" && (
        <section className="panel">
          <div className="panel-heading">
            <h2>Failures</h2>
            <span>{runFailures.length} events</span>
          </div>
          <ul className="event-list">
            {runFailures.map((failure) => (
              <li key={`${failure.path}-${failure.line_number}-${failure.message}`}>
                <strong>{failure.category}</strong>
                <span>{failure.path}</span>
                <p>{failure.message}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      {tab === "artifacts" && (
        <section className="panel">
          <div className="panel-heading">
            <h2>Artifacts</h2>
            <span>{files.length} indexed files</span>
          </div>
          <div className="file-table">
            {files.slice(0, 100).map((file) => (
              <div className="file-row" key={file.path}>
                <span>{file.path}</span>
                <span>{file.kind}</span>
                <span>{file.size_bytes.toLocaleString()} bytes</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
