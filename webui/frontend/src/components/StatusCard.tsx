import type { ReactNode } from "react";

export function StatusCard({
  label,
  value,
  detail,
  tone = "default"
}: {
  label: string;
  value: ReactNode;
  detail?: ReactNode;
  tone?: "default" | "warning" | "success";
}) {
  return (
    <section className={`status-card ${tone}`}>
      <div className="status-label">{label}</div>
      <div className="status-value">{value}</div>
      {detail ? <div className="status-detail">{detail}</div> : null}
    </section>
  );
}

