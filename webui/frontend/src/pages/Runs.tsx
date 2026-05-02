import type { KeyboardEvent, MouseEvent } from "react";
import { useState } from "react";
import { AlertTriangle, GitBranch, Rows3, X } from "lucide-react";

import type { SelectedNode } from "../App";
import { aggregateDisplayName, confidenceLabel } from "../api";
import type { RegistryRunSummary, RunGroupSummary } from "../types";

function scoreLabel(score: number | null): string {
  return score === null ? "n/a" : score.toFixed(3);
}

function spendLabel(spend: number): string {
  return `$${spend.toFixed(2)}`;
}

function runKindLabel(value: string | null): string {
  if (!value) return "Run";
  return aggregateDisplayName(value);
}

function stopRowClick(event: MouseEvent<HTMLButtonElement>) {
  event.stopPropagation();
}

export function RunsPage({
  runs,
  groups,
  onOpenRun,
  onSelectNode
}: {
  runs: RegistryRunSummary[];
  groups: RunGroupSummary[];
  onOpenRun: (archiveRunId: string) => void;
  onSelectNode: (node: SelectedNode) => void;
}) {
  const [selectedRunId, setSelectedRunId] = useState<string | null>(null);
  const selectedRun = runs.find(({ run }) => run.id === selectedRunId) ?? null;

  function handleRowKeyDown(event: KeyboardEvent<HTMLElement>, runId: string) {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    setSelectedRunId(runId);
  }

  return (
    <div className="page-stack">
      <section className="run-group-strip">
        {groups.map((group) => (
          <article className="status-card" key={group.group}>
            <div className="status-label">{group.display_name}</div>
            <div className="status-value">{group.run_count}</div>
            <div className="status-detail">
              {group.actual_evals} evals, best {scoreLabel(group.best_score_max)}, {spendLabel(group.estimated_billable_usd)}
            </div>
          </article>
        ))}
      </section>

      <section className="panel">
        <div className="panel-heading">
          <h2>Runs</h2>
          <span>{runs.length} registry entries</span>
        </div>
        <div className="runs-table">
          <div className="run-row header">
            <span>Run</span>
            <span>Group</span>
            <span>Score</span>
            <span>Evals</span>
            <span>Failures</span>
            <span>Status</span>
          </div>
          {runs.map(({ run, metrics }) => (
            <article
              aria-label={`Open ${run.codename} run details`}
              className={`run-row clickable ${metrics.partial ? "warning" : ""}`}
              key={run.id}
              onClick={() => setSelectedRunId(run.id)}
              onKeyDown={(event) => handleRowKeyDown(event, run.id)}
              role="button"
              tabIndex={0}
            >
              <div>
                <div className="run-name">
                  <Rows3 size={17} />
                  <strong>{run.codename}</strong>
                </div>
                <div className="muted">{run.display_name}</div>
                <div className="tag-row">
                  <span>{run.status}</span>
                  <span>{runKindLabel(run.job_type)}</span>
                </div>
              </div>
              <div>
                <strong>{aggregateDisplayName(run.group)}</strong>
              </div>
              <div>
                <strong>{scoreLabel(metrics.best_mean_utility)}</strong>
                <p>{confidenceLabel(metrics.best_num_evals)}</p>
              </div>
              <div>
                {metrics.actual_evals}/{metrics.planned_evals ?? run.config.planned_evals ?? "n/a"}
              </div>
              <div>{metrics.failure_count}</div>
              <div>{run.status}</div>
            </article>
          ))}
        </div>
      </section>
      {selectedRun ? (
        <aside className="drawer">
          <div className="drawer-header">
            <div>
              <h2>Run Details</h2>
              <p>{selectedRun.run.codename}</p>
            </div>
            <button type="button" className="icon-button" onClick={() => setSelectedRunId(null)} title="Close">
              <X size={18} />
            </button>
          </div>
          <div className="drawer-body">
            <div className="run-detail-actions">
              <button
                className="link-button"
                type="button"
                onClick={(event) => {
                  stopRowClick(event);
                  onOpenRun(selectedRun.run.archive_run_id);
                }}
              >
                Open lineage
              </button>
              {selectedRun.metrics.best_commit_id ? (
                <button
                  className="link-button"
                  type="button"
                  onClick={(event) => {
                    stopRowClick(event);
                    onSelectNode({
                      runId: selectedRun.run.archive_run_id,
                      commitId: selectedRun.metrics.best_commit_id!
                    });
                  }}
                >
                  <GitBranch size={16} /> Open best node
                </button>
              ) : null}
            </div>
            <div className="metric-row">
              <span>Score</span>
              <strong>{scoreLabel(selectedRun.metrics.best_mean_utility)}</strong>
            </div>
            <div className="metric-row">
              <span>Evals</span>
              <strong>
                {selectedRun.metrics.actual_evals}/
                {selectedRun.metrics.planned_evals ?? selectedRun.run.config.planned_evals ?? "n/a"}
              </strong>
            </div>
            <div className="metric-row">
              <span>Failures</span>
              <strong>{selectedRun.metrics.failure_count}</strong>
            </div>
            <h3>Config</h3>
            <div className="run-detail-list">
              <span>Task subset</span>
              <strong>{selectedRun.run.config.task_subset}</strong>
              <span>Seed</span>
              <strong>{selectedRun.run.config.seed ?? "n/a"}</strong>
              <span>Workers</span>
              <strong>{selectedRun.run.config.max_workers ?? "n/a"}</strong>
              <span>Meta model</span>
              <strong>{selectedRun.run.config.self_improve_llm}</strong>
              <span>Worker model</span>
              <strong>{selectedRun.run.config.downstream_llm}</strong>
            </div>
            <h3>Notes</h3>
            <p>{selectedRun.run.notes || "No notes recorded."}</p>
            <h3>Paths</h3>
            <code className="run-detail-path">{selectedRun.run.archive_dir}</code>
            {selectedRun.run.output_dir ? <code className="run-detail-path">{selectedRun.run.output_dir}</code> : null}
            {selectedRun.metrics.failure_count > 0 || selectedRun.metrics.partial ? (
              <div className="inline-warning">
                <AlertTriangle size={14} /> {selectedRun.metrics.failure_count} failures
              </div>
            ) : null}
          </div>
        </aside>
      ) : null}
    </div>
  );
}
