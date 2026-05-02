import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";

import { api } from "./api";
import { Layout, type PageKey } from "./components/Layout";
import { NodeDrawer } from "./components/NodeDrawer";
import { ArchivePage } from "./pages/Archive";
import { ComparePage } from "./pages/Compare";
import { FailuresPage } from "./pages/Failures";
import { LineagePage } from "./pages/Lineage";
import { NodesPage } from "./pages/Nodes";
import { OverviewPage } from "./pages/Overview";
import { PerformancePage } from "./pages/Performance";
import { RunsPage } from "./pages/Runs";
import type { LineageGraph } from "./types";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      retry: 1
    }
  }
});

export interface SelectedNode {
  runId: string;
  commitId: string;
}

function Workbench() {
  const [page, setPage] = useState<PageKey>("runs");
  const [selectedNode, setSelectedNode] = useState<SelectedNode | null>(null);
  const [selectedLineageRun, setSelectedLineageRun] = useState<string | null>(null);
  const summary = useQuery({ queryKey: ["summary"], queryFn: api.summary });
  const stages = useQuery({ queryKey: ["stages"], queryFn: api.stages });
  const performance = useQuery({ queryKey: ["performance"], queryFn: api.performance });
  const lineageRuns = useQuery({ queryKey: ["lineageRuns"], queryFn: api.lineageRuns });
  const failures = useQuery({ queryKey: ["failures"], queryFn: api.failures });
  const files = useQuery({ queryKey: ["files"], queryFn: api.files });
  const runs = useQuery({ queryKey: ["runs"], queryFn: api.runs });
  const runGroups = useQuery({ queryKey: ["runGroups"], queryFn: api.runGroups });
  const views = useQuery({ queryKey: ["views"], queryFn: api.views });

  const defaultRunId = selectedLineageRun ?? lineageRuns.data?.[0] ?? summary.data?.best_run_id ?? "";
  const lineage = useQuery({
    queryKey: ["lineage", defaultRunId],
    queryFn: () => api.lineage(defaultRunId),
    enabled: Boolean(defaultRunId)
  });
  const defaultViewId = views.data?.[0]?.id ?? "";
  const aggregate = useQuery({
    queryKey: ["aggregate", defaultViewId],
    queryFn: () => api.aggregateView(defaultViewId),
    enabled: Boolean(defaultViewId)
  });

  const graphs = useMemo<LineageGraph[]>(() => (lineage.data ? [lineage.data] : []), [lineage.data]);
  const loading = summary.isLoading || stages.isLoading || performance.isLoading || runs.isLoading;
  const error =
    summary.error ||
    stages.error ||
    performance.error ||
    lineageRuns.error ||
    failures.error ||
    files.error ||
    runs.error ||
    runGroups.error ||
    views.error ||
    aggregate.error;

  return (
    <Layout page={page} onPageChange={setPage} loading={loading} error={error}>
      {page === "runs" && (
        <RunsPage
          runs={runs.data ?? []}
          groups={runGroups.data ?? []}
          onOpenRun={(archiveRunId) => {
            setSelectedLineageRun(archiveRunId);
            setPage("lineage");
          }}
          onSelectNode={setSelectedNode}
        />
      )}
      {page === "compare" && <ComparePage views={views.data ?? []} aggregate={aggregate.data} />}
      {page === "overview" && (
        <OverviewPage
          summary={summary.data}
          stages={stages.data ?? []}
          performance={performance.data ?? []}
          lineage={lineage.data}
          failures={failures.data ?? []}
          onSelectNode={setSelectedNode}
        />
      )}
      {page === "performance" && (
        <PerformancePage performance={performance.data ?? []} stages={stages.data ?? []} />
      )}
      {page === "lineage" && (
        <LineagePage
          runs={lineageRuns.data ?? []}
          graph={lineage.data}
          onSelectNode={setSelectedNode}
        />
      )}
      {page === "nodes" && (
        <NodesPage graphs={graphs} onSelectNode={setSelectedNode} selectedBest={summary.data?.best_commit_id} />
      )}
      {page === "failures" && <FailuresPage failures={failures.data ?? []} />}
      {page === "archive" && <ArchivePage files={files.data ?? []} summary={summary.data} />}
      <NodeDrawer selected={selectedNode} onClose={() => setSelectedNode(null)} />
    </Layout>
  );
}

export function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <Workbench />
    </QueryClientProvider>
  );
}

export default App;
