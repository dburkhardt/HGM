import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";

import { api } from "./api";
import { Layout, type PageKey } from "./components/Layout";
import { NodeDrawer } from "./components/NodeDrawer";
import { ArchivePage } from "./pages/Archive";
import { ComparePage } from "./pages/Compare";
import { FailuresPage } from "./pages/Failures";
import { NodesPage } from "./pages/Nodes";
import { OverviewPage } from "./pages/Overview";
import { PerformancePage } from "./pages/Performance";
import { RunDetailPage, type RunTab } from "./pages/RunDetail";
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
  tab: RunTab | null;
  fileNodeId: string | null;
  filePath: string | null;
}

const validPages = new Set<PageKey>([
  "runs",
  "run",
  "compare",
  "overview",
  "performance",
  "nodes",
  "failures",
  "archive"
]);
const validRunTabs = new Set<RunTab>(["summary", "lineage", "nodes", "failures", "files"]);

function readRoute(): RouteState {
  const params = new URLSearchParams(window.location.search);
  const rawPage = params.get("page");
  if (rawPage === "lineage") {
    return {
      page: "run",
      runId: params.get("run"),
      nodeId: params.get("node"),
      tab: "lineage",
      fileNodeId: null,
      filePath: null
    };
  }
  const page = rawPage && validPages.has(rawPage as PageKey) ? (rawPage as PageKey) : "runs";
  const rawTab = params.get("tab");
  const normalizedTab = rawTab === "artifacts" ? "files" : rawTab;
  const tab =
    page === "run" && normalizedTab && validRunTabs.has(normalizedTab as RunTab)
      ? (normalizedTab as RunTab)
      : page === "run"
        ? "summary"
        : null;
  return {
    page,
    runId: params.get("run"),
    nodeId: params.get("node"),
    tab,
    fileNodeId: params.get("fileNode"),
    filePath: params.get("filePath")
  };
}

function routeSearch(route: RouteState): string {
  const params = new URLSearchParams();
  params.set("page", route.page);
  if (route.runId) params.set("run", route.runId);
  if (route.page === "run" && route.tab) params.set("tab", route.tab);
  if (route.nodeId) params.set("node", route.nodeId);
  if (route.page === "run" && route.tab === "files" && route.fileNodeId) params.set("fileNode", route.fileNodeId);
  if (route.page === "run" && route.tab === "files" && route.filePath) params.set("filePath", route.filePath);
  return `?${params.toString()}`;
}

function writeRoute(route: RouteState, mode: "push" | "replace" = "push") {
  const next = `${window.location.pathname}${routeSearch(route)}${window.location.hash}`;
  if (next === `${window.location.pathname}${window.location.search}${window.location.hash}`) return;
  if (mode === "replace") window.history.replaceState(route, "", next);
  else window.history.pushState(route, "", next);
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
    writeRoute(route, "replace");
    const handlePopState = () => setRoute(readRoute());
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [route]);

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
  const openNodeSource = (node: SelectedNode, path: string | null) =>
    navigate({
      page: "run",
      runId: node.runId,
      nodeId: null,
      tab: "files",
      fileNodeId: node.commitId,
      filePath: path
    });
  const changePage = (nextPage: PageKey) => {
    navigate({
      page: nextPage,
      runId: null,
      nodeId: null,
      tab: null,
      fileNodeId: null,
      filePath: null
    });
  };
  const selectedRun = runs.data?.find(({ run }) => run.archive_run_id === defaultRunId || run.id === defaultRunId) ?? null;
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
          onOpenRun={(archiveRunId) =>
            navigate({ page: "run", runId: archiveRunId, nodeId: null, tab: "summary", fileNodeId: null, filePath: null })
          }
        />
      )}
      {route.page === "run" && (
        <RunDetailPage
          run={selectedRun}
          graph={lineage.data}
          failures={failures.data ?? []}
          tab={route.tab ?? "summary"}
          fileNodeId={route.fileNodeId}
          filePath={route.filePath}
          onBack={() => navigate({ page: "runs", runId: null, nodeId: null, tab: null, fileNodeId: null, filePath: null })}
          onSelectNode={openNode}
          onSelectFileNode={(commitId) =>
            navigate({ page: "run", runId: defaultRunId, nodeId: null, tab: "files", fileNodeId: commitId, filePath: null })
          }
          onSelectFilePath={(path) => navigate({ page: "run", runId: defaultRunId, nodeId: null, tab: "files", filePath: path })}
          onTabChange={(tab) =>
            navigate({
              page: "run",
              runId: defaultRunId,
              nodeId: null,
              tab,
              fileNodeId: tab === "files" ? route.fileNodeId : null,
              filePath: tab === "files" ? route.filePath : null
            })
          }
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
      {route.page === "nodes" && (
        <NodesPage graphs={graphs} onSelectNode={openNode} selectedBest={summary.data?.best_commit_id} />
      )}
      {route.page === "failures" && <FailuresPage failures={failures.data ?? []} />}
      {route.page === "archive" && <ArchivePage files={files.data ?? []} summary={summary.data} />}
      <NodeDrawer
        lineage={lineage.data}
        selected={selectedNode}
        onClose={() => navigate({ nodeId: null })}
        onSelectNode={openNode}
        onOpenSource={openNodeSource}
      />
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
