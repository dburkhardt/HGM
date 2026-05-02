export interface ArchiveSummary {
  archive_dir: string;
  tarball_path: string | null;
  verified_artifacts: number;
  estimated_billable_usd: number;
  run_count: number;
  best_run_id: string | null;
  best_commit_id: string | null;
  best_mean_utility: number | null;
  best_num_evals: number | null;
  generated_at: string | null;
  warnings: string[];
}

export interface StageSummary {
  label: string;
  run_id: string | null;
  description: string;
  seed: number | null;
  planned_evals: number | null;
  actual_evals: number | null;
  max_workers: number | null;
  started_at: string | null;
  returncode: number | null;
  command: string[];
  output_dir: string | null;
  caveats: string[];
}

export interface PerformancePoint {
  run_id: string;
  stage_label: string;
  checkpoint_index: number;
  n_task_evals: number;
  node_count: number;
  total_node_evals: number;
  best_commit_id: string | null;
  best_parent_id: number | null;
  best_mean_utility: number | null;
  best_num_evals: number | null;
  low_confidence: boolean;
  partial_stage: boolean;
}

export interface LineageNode {
  id: number;
  parent_id: number | null;
  commit_id: string;
  mean_utility: number | null;
  num_evals: number;
  low_confidence: boolean;
  selected_best: boolean;
  robust_candidate: boolean;
  source: "archive" | "local_output";
}

export interface LineageEdge {
  source: number;
  target: number;
}

export interface LineageGraph {
  run_id: string;
  stage_label: string;
  n_task_evals: number;
  nodes: LineageNode[];
  edges: LineageEdge[];
}

export interface DiffSummary {
  available: boolean;
  source: "archive" | "local_output" | "missing";
  path: string | null;
  files_changed: string[];
  additions: number;
  deletions: number;
  raw: string | null;
}

export interface NodeDetail {
  run_id: string;
  stage_label: string;
  commit_id: string;
  node_id: number | null;
  parent_id: number | null;
  children: number[];
  mean_utility: number | null;
  num_evals: number;
  low_confidence: boolean;
  selected_best: boolean;
  robust_candidate: boolean;
  artifact_paths: Record<string, string>;
  diff: DiffSummary;
}

export interface NodeSourceFile {
  path: string;
  name: string;
  size_bytes: number;
  kind: "text" | "binary" | "large";
  language: string | null;
}

export interface NodeSourceSummary {
  run_id: string;
  commit_id: string;
  root_path: string;
  applied: boolean;
  error: string | null;
  files: NodeSourceFile[];
}

export interface NodeSourceContent {
  path: string;
  size_bytes: number;
  kind: "text" | "binary" | "large";
  language: string | null;
  content: string | null;
  truncated: boolean;
}

export interface FailureEvent {
  stage_label: string | null;
  category: string;
  message: string;
  path: string;
  line_number: number | null;
  severity: "info" | "warning" | "error";
}

export interface ArchiveFile {
  path: string;
  size_bytes: number;
  sha256: string | null;
  kind: "text" | "binary" | "large";
}

export interface RunConfig {
  self_improve_llm: string;
  diagnose_llm: string;
  downstream_llm: string;
  task_subset: string;
  alpha: number;
  beta: number;
  cool_down: boolean;
  seed: number | null;
  planned_evals: number | null;
  max_workers: number | null;
}

export interface RegistryRun {
  id: string;
  codename: string;
  display_name: string;
  group: string | null;
  job_type: string | null;
  status: string;
  tags: string[];
  notes: string;
  archive_dir: string;
  archive_run_id: string;
  output_dir: string | null;
  created_at: string | null;
  config: RunConfig;
}

export interface RunMetrics {
  actual_evals: number;
  planned_evals: number | null;
  estimated_billable_usd: number;
  best_commit_id: string | null;
  best_mean_utility: number | null;
  best_num_evals: number | null;
  low_confidence: boolean;
  failure_count: number;
  artifact_count: number;
  partial: boolean;
  warnings: string[];
}

export interface RegistryRunSummary {
  run: RegistryRun;
  metrics: RunMetrics;
}

export interface RunGroupSummary {
  group: string;
  display_name: string;
  run_count: number;
  actual_evals: number;
  estimated_billable_usd: number;
  best_score_max: number | null;
  failure_count: number;
}

export interface SavedViewFilter {
  group: string | null;
  job_type: string | null;
  tags: string[];
  run_ids: string[];
}

export interface SavedViewAggregate {
  x: string;
  y: string;
  function: string;
  range: string;
}

export interface SavedView {
  id: string;
  display_name: string;
  filter: SavedViewFilter;
  aggregate: SavedViewAggregate;
}

export interface AggregatePoint {
  x: number;
  value: number | null;
  samples: number;
  minimum: number | null;
  maximum: number | null;
}

export interface AggregateSeries {
  view_id: string;
  group: string | null;
  function: string;
  points: AggregatePoint[];
}

export interface PerformanceSeriesPoint {
  name: string;
  value: [number, number];
  commitId: string | null;
  lowConfidence: boolean;
  partialStage: boolean;
}
