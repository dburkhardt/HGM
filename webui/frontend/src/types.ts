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

export interface PerformanceSeriesPoint {
  name: string;
  value: [number, number];
  commitId: string | null;
  lowConfidence: boolean;
  partialStage: boolean;
}

