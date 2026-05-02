import { AlertTriangle, GitBranch, Rows3 } from "lucide-react";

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
            <span>Config</span>
            <span>Result</span>
            <span>Evidence</span>
          </div>
          {runs.map(({ run, metrics }) => (
            <article className={`run-row ${metrics.partial ? "warning" : ""}`} key={run.id}>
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
                <p>{run.notes}</p>
              </div>
              <div className="config-grid">
                <span>{run.config.task_subset}</span>
                <span>seed {run.config.seed ?? "n/a"}</span>
                <span>planned {run.config.planned_evals ?? "n/a"}</span>
                <span>workers {run.config.max_workers ?? "n/a"}</span>
                <span>meta {run.config.self_improve_llm}</span>
                <span>worker {run.config.downstream_llm}</span>
              </div>
              <div>
                <strong>{scoreLabel(metrics.best_mean_utility)}</strong>
                <p>
                  {metrics.actual_evals}/{metrics.planned_evals ?? run.config.planned_evals ?? "n/a"} evals
                </p>
                <p>{confidenceLabel(metrics.best_num_evals)}</p>
              </div>
              <div className="run-actions">
                {metrics.best_commit_id ? (
                  <button
                    className="link-button"
                    type="button"
                    onClick={() => onSelectNode({ runId: run.archive_run_id, commitId: metrics.best_commit_id! })}
                  >
                    <GitBranch size={16} /> best node
                  </button>
                ) : null}
                <button className="link-button" type="button" onClick={() => onOpenRun(run.archive_run_id)}>
                  lineage
                </button>
                {metrics.failure_count > 0 || metrics.partial ? (
                  <div className="inline-warning">
                    <AlertTriangle size={14} /> {metrics.failure_count} failures
                  </div>
                ) : null}
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
