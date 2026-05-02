import { AlertTriangle, CheckCircle2, DollarSign, GitBranch, Target } from "lucide-react";

import { confidenceLabel } from "../api";
import type { SelectedNode } from "../App";
import { LineagePreview } from "../components/LineagePreview";
import { PerformanceChart } from "../components/PerformanceChart";
import { StageGlossary } from "../components/StageGlossary";
import { StatusCard } from "../components/StatusCard";
import type { ArchiveSummary, FailureEvent, LineageGraph, PerformancePoint, StageSummary } from "../types";

export function OverviewPage({
  summary,
  stages,
  performance,
  lineage,
  failures,
  onSelectNode
}: {
  summary?: ArchiveSummary;
  stages: StageSummary[];
  performance: PerformancePoint[];
  lineage?: LineageGraph;
  failures: FailureEvent[];
  onSelectNode: (node: SelectedNode) => void;
}) {
  const totalEvals = stages.reduce((sum, stage) => sum + (stage.actual_evals ?? 0), 0);
  const bestNode = summary?.best_run_id && summary.best_commit_id
    ? { runId: summary.best_run_id, commitId: summary.best_commit_id }
    : null;
  return (
    <div className="page-stack">
      <div className="status-grid">
        <StatusCard
          label="Archive"
          value={
            <span className="value-with-icon">
              <CheckCircle2 size={22} /> {summary?.verified_artifacts ?? 0}
            </span>
          }
          detail="verified artifacts"
          tone="success"
        />
        <StatusCard
          label="Spend"
          value={
            <span className="value-with-icon">
              <DollarSign size={22} /> {summary?.estimated_billable_usd.toFixed(2) ?? "0.00"}
            </span>
          }
          detail="parsed billable GPT-5.5 spend"
        />
        <StatusCard
          label="Task evals"
          value={
            <span className="value-with-icon">
              <Target size={22} /> {totalEvals}
            </span>
          }
          detail="completed across independent budget-ladder runs"
        />
        <StatusCard
          label="Selected node"
          value={
            <button
              className="link-button"
              type="button"
              disabled={!bestNode}
              onClick={() => bestNode && onSelectNode(bestNode)}
            >
              <GitBranch size={22} /> {summary?.best_commit_id?.slice(0, 15) ?? "n/a"}
            </button>
          }
          detail={confidenceLabel(summary?.best_num_evals)}
          tone={summary?.best_num_evals && summary.best_num_evals < 10 ? "warning" : "default"}
        />
      </div>

      {summary?.warnings.length ? (
        <section className="warning-band">
          <AlertTriangle size={20} />
          <div>
            <strong>Caveats</strong>
            <ul>
              {summary.warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          </div>
        </section>
      ) : null}

      <div className="overview-grid">
        <PerformanceChart performance={performance} stages={stages} compact />
        <LineagePreview graph={lineage} onSelectNode={onSelectNode} />
      </div>

      <StageGlossary stages={stages} />

      <div className="overview-grid lower">
        <section className="panel">
          <div className="panel-heading">
            <h2>Selected Candidate</h2>
            <span>Why the archive selected it</span>
          </div>
          <p>
            The archive-selected node is <strong>{summary?.best_commit_id ?? "n/a"}</strong> from{" "}
            <strong>{summary?.best_run_id ?? "n/a"}</strong>, with score{" "}
            <strong>{summary?.best_mean_utility?.toFixed(3) ?? "n/a"}</strong> over{" "}
            <strong>{summary?.best_num_evals ?? 0}</strong> evals.
          </p>
          <p className="muted">
            The UI separates this from robust candidates because low eval counts can overstate score.
          </p>
        </section>
        <section className="panel">
          <div className="panel-heading">
            <h2>Failure Queue</h2>
            <span>{failures.length} parsed events</span>
          </div>
          <ul className="event-list">
            {failures.slice(0, 5).map((failure) => (
              <li key={`${failure.path}:${failure.line_number}:${failure.message}`}>
                <strong>{failure.category}</strong>
                <span>{failure.stage_label ?? "control"}</span>
                <p>{failure.message}</p>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}
