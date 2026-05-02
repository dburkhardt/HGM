import type { FailureEvent } from "../types";

export function FailuresPage({ failures }: { failures: FailureEvent[] }) {
  const grouped = failures.reduce<Map<string, FailureEvent[]>>((groups, failure) => {
    const events = groups.get(failure.category) ?? [];
    events.push(failure);
    groups.set(failure.category, events);
    return groups;
  }, new Map<string, FailureEvent[]>());

  return (
    <div className="page-stack">
      {[...grouped.entries()].map(([category, events]) => (
        <section className="panel" key={category}>
          <div className="panel-heading">
            <h2>{category}</h2>
            <span>{events.length} events</span>
          </div>
          <ul className="event-list detailed">
            {events.slice(0, 80).map((event) => (
              <li key={`${event.path}:${event.line_number}:${event.message}`}>
                <strong>{event.stage_label ?? "control"}</strong>
                <span>
                  {event.path}
                  {event.line_number ? `:${event.line_number}` : ""}
                </span>
                <p>{event.message}</p>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
