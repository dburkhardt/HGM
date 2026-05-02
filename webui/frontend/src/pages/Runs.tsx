import type { KeyboardEvent, MouseEvent } from "react";
import { useMemo, useState } from "react";
import { AlertTriangle, ChevronDown, ChevronRight, GitBranch, Rows3, X } from "lucide-react";

import type { SelectedNode } from "../App";
import { aggregateDisplayName, confidenceLabel } from "../api";
import type { RegistryRunSummary, RunGroupSummary } from "../types";

function scoreLabel(score: number | null): string {
  return score === null ? "n/a" : score.toFixed(3);
}

function runKindLabel(value: string | null): string {
  if (!value) return "Run";
  return aggregateDisplayName(value);
}

function stopRowClick(event: MouseEvent<HTMLButtonElement>) {
  event.stopPropagation();
}

function MetricHeading({ label, description }: { label: string; description: string }) {
  return (
    <span className="metric-heading">
      {label}
      <button className="metric-help" type="button" aria-label={`${label}: ${description}`} title={description}>
        ?
      </button>
    </span>
  );
}

function groupDescription(group: string): string {
  if (group === "initial test with nemotron") {
    return "Shared HGM/NVIDIA config family; runs remain independent.";
  }
  return "Grouped independent runs.";
}

export function RunsPage({
  runs,
  groups,
  selectedArchiveRunId,
  onOpenRun,
  onSelectRun,
  onSelectNode
}: {
  runs: RegistryRunSummary[];
  groups: RunGroupSummary[];
  selectedArchiveRunId: string | null;
  onOpenRun: (archiveRunId: string) => void;
  onSelectRun: (archiveRunId: string | null) => void;
  onSelectNode: (node: SelectedNode) => void;
}) {
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(() => new Set());
  const selectedRun = runs.find(({ run }) => run.archive_run_id === selectedArchiveRunId) ?? null;
  const runsByGroup = useMemo(() => {
    const grouped = new Map<string, RegistryRunSummary[]>();
    for (const run of runs) {
      const group = run.run.group ?? "ungrouped";
      grouped.set(group, [...(grouped.get(group) ?? []), run]);
    }
    return [...grouped.entries()].sort(([left], [right]) => left.localeCompare(right));
  }, [runs]);
  const groupSummaryByName = useMemo(() => new Map(groups.map((group) => [group.group, group])), [groups]);

  function handleRowKeyDown(event: KeyboardEvent<HTMLElement>, runId: string) {
    if (event.key !== "Enter" && event.key !== " ") return;
    event.preventDefault();
    onSelectRun(runId);
  }

  function toggleGroup(group: string) {
    setCollapsedGroups((current) => {
      const next = new Set(current);
      if (next.has(group)) next.delete(group);
      else next.add(group);
      return next;
    });
  }

  return (
    <div className="page-stack">
      <section className="panel">
        <div className="panel-heading">
          <h2>Runs</h2>
          <span>{runs.length} registry entries</span>
        </div>
        <div className="runs-table">
          <div className="run-row header">
            <span aria-hidden="true" />
            <span>Run</span>
            <span>Description</span>
            <MetricHeading label="Score" description="Mean utility from archived task evaluations. Higher is better." />
            <MetricHeading label="Evals" description="Completed task evaluations over planned evaluations." />
            <MetricHeading label="Failures" description="Parsed failure events from logs for that run. Lower is better." />
          </div>
          {runsByGroup.map(([group, groupRuns]) => {
            const groupSummary = groupSummaryByName.get(group);
            const collapsed = collapsedGroups.has(group);
            const displayName = groupSummary?.display_name ?? aggregateDisplayName(group);
            return (
              <div className="run-group" key={group}>
                <div className="run-row group-row">
                  <button
                    aria-label={`${collapsed ? "Expand" : "Collapse"} ${displayName}`}
                    className="icon-button compact"
                    onClick={() => toggleGroup(group)}
                    title={`${collapsed ? "Expand" : "Collapse"} ${displayName}`}
                    type="button"
                  >
                    {collapsed ? <ChevronRight size={16} /> : <ChevronDown size={16} />}
                  </button>
                  <div>
                    <strong>{displayName}</strong> <span className="muted">({groupRuns.length} runs)</span>
                  </div>
                  <div className="muted">{groupDescription(group)}</div>
                  <div>{scoreLabel(groupSummary?.best_score_max ?? null)}</div>
                  <div>{groupSummary?.actual_evals ?? groupRuns.reduce((sum, item) => sum + item.metrics.actual_evals, 0)}</div>
                  <div>{groupSummary?.failure_count ?? groupRuns.reduce((sum, item) => sum + item.metrics.failure_count, 0)}</div>
                </div>
                {!collapsed
                  ? groupRuns.map(({ run, metrics }) => (
                      <article
                        aria-label={`Open ${run.codename} run details`}
                        className={`run-row clickable ${metrics.partial ? "warning" : ""}`}
                        key={run.id}
                        onClick={() => onSelectRun(run.archive_run_id)}
                        onKeyDown={(event) => handleRowKeyDown(event, run.archive_run_id)}
                        role="button"
                        tabIndex={0}
                      >
                        <span aria-hidden="true" />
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
                        <div className="run-description">{run.notes || "No description recorded."}</div>
                        <div>
                          <strong>{scoreLabel(metrics.best_mean_utility)}</strong>
                          <p>{confidenceLabel(metrics.best_num_evals)}</p>
                        </div>
                        <div>
                          {metrics.actual_evals}/{metrics.planned_evals ?? run.config.planned_evals ?? "n/a"}
                        </div>
                        <div>{metrics.failure_count}</div>
                      </article>
                    ))
                  : null}
              </div>
            );
          })}
        </div>
      </section>
      {selectedRun ? (
        <aside className="drawer">
          <div className="drawer-header">
            <div>
              <h2>Run Details</h2>
              <p>{selectedRun.run.codename}</p>
            </div>
            <button type="button" className="icon-button" onClick={() => onSelectRun(null)} title="Close">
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
