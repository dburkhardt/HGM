import { stageCompletionLabel } from "../api";
import type { StageSummary } from "../types";

export function StageGlossary({ stages }: { stages: StageSummary[] }) {
  return (
    <section className="panel">
      <div className="panel-heading">
        <h2>Budget Ladder Runs</h2>
        <span>Run Ladder labels, not one continuous job</span>
      </div>
      <p className="muted">
        Smoke, Trend A, Trend B, Trend C, and Trend D are independent HGM executions that reuse the same rollout
        configuration family so we can compare performance and variance at different evaluation budgets.
      </p>
      <div className="stage-grid">
        {stages.map((stage) => (
          <article className={`stage-card ${stage.caveats.length ? "warning" : ""}`} key={stage.label}>
            <div className="stage-title">{stage.label}</div>
            <div className="stage-meta">{stageCompletionLabel(stage)}</div>
            <p>{stage.description}</p>
            <dl>
              <div>
                <dt>Seed</dt>
                <dd>{stage.seed ?? "n/a"}</dd>
              </div>
              <div>
                <dt>Workers</dt>
                <dd>{stage.max_workers ?? "n/a"}</dd>
              </div>
            </dl>
            {stage.caveats.map((caveat) => (
              <div className="inline-warning" key={caveat}>
                {caveat}
              </div>
            ))}
          </article>
        ))}
      </div>
    </section>
  );
}
