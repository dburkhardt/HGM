import type { KeyboardEvent } from "react";
import { useMemo, useState } from "react";
import { ChevronDown, ChevronRight, Rows3 } from "lucide-react";

import { aggregateDisplayName, confidenceLabel } from "../api";
import type { RegistryRunSummary, RunGroupSummary } from "../types";

function scoreLabel(score: number | null): string {
  return score === null ? "n/a" : score.toFixed(3);
}

function runKindLabel(value: string | null): string {
  if (!value) return "Run";
  return aggregateDisplayName(value);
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
  onOpenRun
}: {
  runs: RegistryRunSummary[];
  groups: RunGroupSummary[];
  onOpenRun: (archiveRunId: string) => void;
}) {
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(() => new Set());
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
    onOpenRun(runId);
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
                        onClick={() => onOpenRun(run.archive_run_id)}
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
    </div>
  );
}
