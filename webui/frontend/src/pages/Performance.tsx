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
          This chart shows best-found score across the budget ladder by placing each independent HGM execution on a
          cumulative task-evaluation axis. It is useful for visualizing the staged rollout, but run-to-run comparisons
          should use the registry group and saved aggregate views because each Trend run is a separate execution.
        </p>
      </section>
    </div>
  );
}
