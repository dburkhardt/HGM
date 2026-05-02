import { Archive, ChartLine, GitCompare, GitFork, Home, ListTree, Rows3, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";

export type PageKey = "runs" | "compare" | "overview" | "performance" | "lineage" | "nodes" | "failures" | "archive";

const nav = [
  { key: "runs" as const, label: "Runs", icon: Rows3 },
  { key: "compare" as const, label: "Compare", icon: GitCompare },
  { key: "overview" as const, label: "Overview", icon: Home },
  { key: "performance" as const, label: "Performance", icon: ChartLine },
  { key: "lineage" as const, label: "Lineage", icon: GitFork },
  { key: "nodes" as const, label: "Nodes", icon: ListTree },
  { key: "failures" as const, label: "Failures", icon: TriangleAlert },
  { key: "archive" as const, label: "Archive", icon: Archive }
];

export function Layout({
  page,
  onPageChange,
  loading,
  error,
  children
}: {
  page: PageKey;
  onPageChange: (page: PageKey) => void;
  loading: boolean;
  error: unknown;
  children: ReactNode;
}) {
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-mark">H</div>
          <div>
            <div className="brand-title">HGM Workbench</div>
            <div className="brand-subtitle">NVIDIA rollout</div>
          </div>
        </div>
        <nav className="nav-list">
          {nav.map((item) => {
            const Icon = item.icon;
            return (
              <button
                className={`nav-button ${page === item.key ? "active" : ""}`}
                key={item.key}
                type="button"
                onClick={() => onPageChange(item.key)}
                title={item.label}
              >
                <Icon size={18} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </aside>
      <main className="main">
        <header className="topbar">
          <div>
            <h1>HGM NVIDIA Rollout Evidence Workbench</h1>
            <p>Operator view for archive, lineage, performance, node evidence, and failure modes.</p>
          </div>
          {loading && <div className="status-pill">Loading archive</div>}
          {error ? <div className="status-pill danger">API issue</div> : null}
        </header>
        {children}
      </main>
    </div>
  );
}
