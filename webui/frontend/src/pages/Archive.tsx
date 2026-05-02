import type { ArchiveFile, ArchiveSummary } from "../types";

export function ArchivePage({ files, summary }: { files: ArchiveFile[]; summary?: ArchiveSummary }) {
  return (
    <div className="page-stack">
      <section className="panel">
        <div className="panel-heading">
          <h2>Archive</h2>
          <span>{summary?.archive_dir}</span>
        </div>
        <p>
          Tarball: <code>{summary?.tarball_path ?? "missing"}</code>
        </p>
      </section>
      <section className="panel">
        <div className="panel-heading">
          <h2>Manifest Files</h2>
          <span>{files.length} entries</span>
        </div>
        <div className="table file-table">
          <div className="table-row header">
            <span>Path</span>
            <span>Size</span>
            <span>Kind</span>
          </div>
          {files.slice(0, 400).map((file) => (
            <div className="table-row" key={file.path}>
              <span>{file.path}</span>
              <span>{file.size_bytes.toLocaleString()}</span>
              <span>{file.kind}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

