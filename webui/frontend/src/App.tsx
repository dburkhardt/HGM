import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";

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

interface RouteState {
  page: PageKey;
  runId: string | null;
  nodeId: string | null;
}

const validPages = new Set<PageKey>([
  "runs",
  "compare",
  "overview",
  "performance",
  "lineage",
  "nodes",
  "failures",
  "archive"
]);

function readRoute(): RouteState {
  const params = new URLSearchParams(window.location.search);
  const rawPage = params.get("page");
  const page = rawPage && validPages.has(rawPage as PageKey) ? (rawPage as PageKey) : "runs";
  return {
    page,
    runId: params.get("run"),
    nodeId: params.get("node")
  };
}

function routeSearch(route: RouteState): string {
  const params = new URLSearchParams();
  params.set("page", route.page);
  if (route.runId) params.set("run", route.runId);
  if (route.nodeId) params.set("node", route.nodeId);
  return `?${params.toString()}`;
}

function writeRoute(route: RouteState) {
  const next = `${window.location.pathname}${routeSearch(route)}${window.location.hash}`;
  if (next === `${window.location.pathname}${window.location.search}${window.location.hash}`) return;
  window.history.pushState(route, "", next);
}

function Workbench() {
  const [route, setRoute] = useState<RouteState>(() => readRoute());
  const summary = useQuery({ queryKey: ["summary"], queryFn: api.summary });
  const stages = useQuery({ queryKey: ["stages"], queryFn: api.stages });
  const performance = useQuery({ queryKey: ["performance"], queryFn: api.performance });
  const lineageRuns = useQuery({ queryKey: ["lineageRuns"], queryFn: api.lineageRuns });
  const failures = useQuery({ queryKey: ["failures"], queryFn: api.failures });
  const files = useQuery({ queryKey: ["files"], queryFn: api.files });
  const runs = useQuery({ queryKey: ["runs"], queryFn: api.runs });
  const runGroups = useQuery({ queryKey: ["runGroups"], queryFn: api.runGroups });
  const views = useQuery({ queryKey: ["views"], queryFn: api.views });

  useEffect(() => {
    const handlePopState = () => setRoute(readRoute());
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  function navigate(next: Partial<RouteState>) {
    setRoute((current) => {
      const merged = { ...current, ...next };
      writeRoute(merged);
      return merged;
    });
  }

  const defaultRunId = route.runId ?? lineageRuns.data?.[0] ?? summary.data?.best_run_id ?? "";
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
  const selectedNode =
    route.runId && route.nodeId ? { runId: route.runId, commitId: route.nodeId } : null;
  const openNode = (node: SelectedNode) => navigate({ runId: node.runId, nodeId: node.commitId });
  const changePage = (nextPage: PageKey) => {
    navigate({
      page: nextPage,
      runId: nextPage === "lineage" ? defaultRunId || route.runId : null,
      nodeId: null
    });
  };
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
    <Layout page={route.page} onPageChange={changePage} loading={loading} error={error}>
      {route.page === "runs" && (
        <RunsPage
          runs={runs.data ?? []}
          groups={runGroups.data ?? []}
          selectedArchiveRunId={route.nodeId ? null : route.runId}
          onOpenRun={(archiveRunId) => {
            navigate({ page: "lineage", runId: archiveRunId, nodeId: null });
          }}
          onSelectRun={(archiveRunId) => navigate({ page: "runs", runId: archiveRunId, nodeId: null })}
          onSelectNode={openNode}
        />
      )}
      {route.page === "compare" && <ComparePage views={views.data ?? []} aggregate={aggregate.data} />}
      {route.page === "overview" && (
        <OverviewPage
          summary={summary.data}
          stages={stages.data ?? []}
          performance={performance.data ?? []}
          lineage={lineage.data}
          failures={failures.data ?? []}
          onSelectNode={openNode}
        />
      )}
      {route.page === "performance" && (
        <PerformancePage performance={performance.data ?? []} stages={stages.data ?? []} />
      )}
      {route.page === "lineage" && (
        <LineagePage
          runs={lineageRuns.data ?? []}
          graph={lineage.data}
          selectedRunId={defaultRunId}
          onRunChange={(runId) => navigate({ page: "lineage", runId, nodeId: null })}
          onSelectNode={(node) => navigate({ page: "lineage", runId: node.runId, nodeId: node.commitId })}
        />
      )}
      {route.page === "nodes" && (
        <NodesPage graphs={graphs} onSelectNode={openNode} selectedBest={summary.data?.best_commit_id} />
      )}
      {route.page === "failures" && <FailuresPage failures={failures.data ?? []} />}
      {route.page === "archive" && <ArchivePage files={files.data ?? []} summary={summary.data} />}
      <NodeDrawer selected={selectedNode} onClose={() => navigate({ nodeId: null })} />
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
