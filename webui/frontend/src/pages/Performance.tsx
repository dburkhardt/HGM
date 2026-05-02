import { PerformanceChart } from "../components/PerformanceChart";
import type { PerformancePoint, StageSummary } from "../types";

export function PerformancePage({
  performance,
  stages
}: {
  performance: PerformancePoint[];
  stages: StageSummary[];
}) {
  return (
    <div className="page-stack">
      <PerformanceChart performance={performance} stages={stages} />
      <section className="panel">
        <div className="panel-heading">
          <h2>Interpretation</h2>
          <span>NVIDIA rollout analog, not a paper reproduction</span>
        </div>
        <p>
          This chart shows the best-found score over cumulative HGM task evaluations for this rollout. It does not
          include DGM/SICA baselines, and low-sample best nodes are flagged elsewhere in the workbench.
        </p>
      </section>
    </div>
  );
}

