const labels = {
  created: "Created return",
  edited: "Edited return details",
  note_added: "Added a note",
  removed: "Removed return",
};

export default function ActivityTimeline({ activity }) {
  return (
    <section className="rounded-lg border border-slate-200 bg-white p-4">
      <h2 className="font-semibold">Activity</h2>
      {activity.length === 0 ? <p className="mt-2 text-sm text-slate-600">No activity recorded yet.</p> : (
        <ol className="mt-3 space-y-3 border-l border-emerald-200 pl-4">
          {activity.map((event) => (
            <li key={event.id}>
              <p className="text-sm font-medium">{event.action === "status_changed"
                ? `${event.previous_status} → ${event.new_status}`
                : labels[event.action]}</p>
              <p className="break-all text-xs text-slate-600">
                {event.actor_email || event.actor_id || "Former staff member"} ·{" "}
                <time dateTime={event.created_at}>{new Date(event.created_at).toLocaleString()}</time>
              </p>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
