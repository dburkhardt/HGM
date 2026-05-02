import type {
  ArchiveFile,
  ArchiveSummary,
  AggregateSeries,
  FailureEvent,
  LineageGraph,
  NodeDetail,
  NodeSourceContent,
  NodeSourceSummary,
  PerformancePoint,
  PerformanceSeriesPoint,
  RegistryRunSummary,
  RunGroupSummary,
  SavedView,
  StageSummary
} from "./types";

async function getJson<T>(path: string): Promise<T> {
  const response = await fetch(path);
  if (!response.ok) {
    throw new Error(`${path} returned ${response.status}`);
  }
  return response.json() as Promise<T>;
}

export const api = {
  summary: () => getJson<ArchiveSummary>("/api/archive/summary"),
  stages: () => getJson<StageSummary[]>("/api/stages"),
  performance: () => getJson<PerformancePoint[]>("/api/performance"),
  lineageRuns: () => getJson<string[]>("/api/lineage"),
  lineage: (runId: string) => getJson<LineageGraph>(`/api/lineage/${encodeURIComponent(runId)}`),
  node: (runId: string, commitId: string) =>
    getJson<NodeDetail>(`/api/nodes/${encodeURIComponent(runId)}/${encodeURIComponent(commitId)}`),
  nodeSource: (runId: string, commitId: string) =>
    getJson<NodeSourceSummary>(`/api/nodes/${encodeURIComponent(runId)}/${encodeURIComponent(commitId)}/source`),
  nodeSourceFile: (runId: string, commitId: string, path: string) =>
    getJson<NodeSourceContent>(
      `/api/nodes/${encodeURIComponent(runId)}/${encodeURIComponent(commitId)}/source/file?path=${encodeURIComponent(path)}`
    ),
  failures: () => getJson<FailureEvent[]>("/api/failures"),
  files: () => getJson<ArchiveFile[]>("/api/archive/files"),
  runs: () => getJson<RegistryRunSummary[]>("/api/runs"),
  runGroups: () => getJson<RunGroupSummary[]>("/api/run-groups"),
  views: () => getJson<SavedView[]>("/api/views"),
  aggregateView: (viewId: string) => getJson<AggregateSeries>(`/api/views/${encodeURIComponent(viewId)}/aggregate`)
};

export function buildPerformanceSeries(
  points: PerformancePoint[],
  stages: StageSummary[] = []
): PerformanceSeriesPoint[] {
  const offsets = new Map<string, number>();
  let cumulative = 0;
  for (const stage of stages) {
    offsets.set(stage.label, cumulative);
    cumulative += stage.actual_evals ?? stage.planned_evals ?? 0;
  }

  return points
    .filter((point) => point.best_mean_utility !== null)
    .map((point) => ({
      name: point.stage_label,
      value: [(offsets.get(point.stage_label) ?? 0) + point.n_task_evals, point.best_mean_utility as number],
      commitId: point.best_commit_id,
      lowConfidence: point.low_confidence,
      partialStage: point.partial_stage
    }));
}

export function stageCompletionLabel(stage: StageSummary): string {
  const actual = stage.actual_evals ?? 0;
  const planned = stage.planned_evals ?? 0;
  const partial = planned > 0 && actual < planned;
  return `${actual}/${planned} evals${partial ? " (partial)" : ""}`;
}

export function confidenceLabel(evals: number | null | undefined): string {
  if (!evals) return "No evals";
  return evals < 10 ? "Low confidence" : "Higher confidence";
}

export function aggregateDisplayName(value: string | null | undefined): string {
  if (!value) return "Ungrouped";
  return value
    .split(/[\s_-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}
