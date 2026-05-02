import ReactECharts from "echarts-for-react";

import { buildPerformanceSeries } from "../api";
import type { PerformancePoint, StageSummary } from "../types";

export function PerformanceChart({
  performance,
  stages,
  compact = false
}: {
  performance: PerformancePoint[];
  stages: StageSummary[];
  compact?: boolean;
}) {
  const points = buildPerformanceSeries(performance, stages);
  const stageLabels = [...new Set(points.map((point) => point.name))];
  const palette = ["#2563eb", "#059669", "#7c3aed", "#f59e0b", "#dc2626", "#475569"];
  const option = {
    animation: false,
    color: palette,
    grid: { left: 48, right: 18, top: 42, bottom: 42 },
    legend: { top: 4, left: 42, itemWidth: 12, itemHeight: 8, textStyle: { color: "#475569" } },
    tooltip: {
      trigger: "item",
      formatter: (params: { data: { name: string; value: [number, number]; commitId: string | null } }) =>
        `${params.data.name}<br/>evals: ${params.data.value[0]}<br/>score: ${params.data.value[1].toFixed(3)}<br/>node: ${params.data.commitId ?? "n/a"}`
    },
    xAxis: { name: "task evals", type: "value" },
    yAxis: { name: "best score", type: "value", min: 0, max: 1 },
    series: stageLabels.map((stageLabel, index) => ({
      name: stageLabel,
      type: "line",
      smooth: false,
      symbolSize: 7,
      data: points.filter((point) => point.name === stageLabel),
      encode: { x: 0, y: 1 },
      lineStyle: { color: palette[index % palette.length], width: 2 },
      itemStyle: { color: palette[index % palette.length] }
    }))
  };

  return (
    <section className="panel chart-panel">
      <div className="panel-heading">
        <h2>Figure 1 Panel 2 Analog</h2>
        <span>Best-found score over cumulative HGM task evals</span>
      </div>
      <ReactECharts option={option} style={{ height: compact ? 260 : 420, width: "100%" }} />
      <div className="stage-strip">
        {stages.map((stage) => (
          <span className={stage.caveats.length ? "warning" : ""} key={stage.label}>
            {stage.label}: {stage.actual_evals ?? 0}/{stage.planned_evals ?? 0}
          </span>
        ))}
      </div>
    </section>
  );
}
