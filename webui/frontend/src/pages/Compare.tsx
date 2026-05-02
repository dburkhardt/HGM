import ReactECharts from "echarts-for-react";

import { aggregateDisplayName } from "../api";
import type { AggregateSeries, SavedView } from "../types";

function metricLabel(value: string): string {
  return aggregateDisplayName(value);
}

export function ComparePage({
  views,
  aggregate
}: {
  views: SavedView[];
  aggregate?: AggregateSeries;
}) {
  const selectedView = views.find((view) => view.id === aggregate?.view_id) ?? views[0];
  const points =
    aggregate?.points
      .filter((point) => point.value !== null)
      .map((point) => ({
        name: `${point.x}`,
        value: [point.x, point.value as number],
        samples: point.samples,
        minimum: point.minimum,
        maximum: point.maximum
      })) ?? [];

  const option = {
    animation: false,
    color: ["#155eef", "#12b76a"],
    grid: { left: 54, right: 24, top: 34, bottom: 46 },
    tooltip: {
      trigger: "item",
      formatter: (params: {
        data: { value: [number, number]; samples: number; minimum: number | null; maximum: number | null };
      }) =>
        `evals: ${params.data.value[0]}<br/>mean: ${params.data.value[1].toFixed(3)}<br/>samples: ${params.data.samples}<br/>range: ${params.data.minimum?.toFixed(3) ?? "n/a"}-${params.data.maximum?.toFixed(3) ?? "n/a"}`
    },
    xAxis: { name: metricLabel(selectedView?.aggregate.x ?? "n_task_evals"), type: "value" },
    yAxis: { name: metricLabel(selectedView?.aggregate.y ?? "best_mean_utility"), type: "value", min: 0, max: 1 },
    series: [
      {
        name: aggregateDisplayName(aggregate?.group),
        type: "line",
        smooth: false,
        symbolSize: 8,
        data: points,
        encode: { x: 0, y: 1 },
        lineStyle: { width: 2 },
        itemStyle: { color: "#155eef" }
      }
    ]
  };

  return (
    <div className="page-stack">
      <section className="panel chart-panel">
        <div className="panel-heading">
          <h2>Compare Runs</h2>
          <span>{selectedView?.display_name ?? "No saved view"}</span>
        </div>
        <ReactECharts option={option} style={{ height: 420, width: "100%" }} />
      </section>

      <section className="panel">
        <div className="panel-heading">
          <h2>Saved Views</h2>
          <span>{views.length} configured aggregations</span>
        </div>
        <div className="config-card">
          <strong>{selectedView?.display_name ?? "n/a"}</strong>
          <p className="muted">
            Group {aggregateDisplayName(selectedView?.filter.group)} uses {selectedView?.aggregate.function ?? "mean"} over{" "}
            {metricLabel(selectedView?.aggregate.y ?? "best_mean_utility")} by{" "}
            {metricLabel(selectedView?.aggregate.x ?? "n_task_evals")}.
          </p>
          <div className="tag-row">
            <span>{aggregate?.points.length ?? 0} aggregate checkpoints</span>
            <span>{points.reduce((sum, point) => sum + point.samples, 0)} samples</span>
          </div>
        </div>
      </section>
    </div>
  );
}
