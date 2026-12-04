// Shows a scheduling conflict as a before/after timeline and asks before changing anything.
const timeOf = (iso) =>
  new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

const dayOf = (iso) =>
  new Date(iso).toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" });

const range = (block) => `${timeOf(block.start_time)} – ${timeOf(block.end_time)}`;

// The scale covers the overlap; a block moved further away is pinned to the edge with its new time.
function Timeline({ label, bars, from, to }) {
  const span = Math.max(1, to - from);
  const pos = (iso) => ((new Date(iso).getTime() - from) / span) * 100;

  return (
    <div className="conflict-timeline">
      <span className="conflict-timeline-label">{label}</span>
      <div className="conflict-track">
        {bars.map((bar) => {
          const later = pos(bar.start_time) > 100;
          const left = later ? 62 : Math.max(0, pos(bar.start_time));
          const width = later ? 38 : Math.max(4, Math.min(100, pos(bar.end_time)) - left);

          return (
            <div
              key={bar.key}
              className={`conflict-bar conflict-bar--${bar.kind}${later ? " conflict-bar--later" : ""}`}
              style={{ left: `${left}%`, width: `${width}%`, top: bar.lane === 0 ? 4 : 32 }}
              title={`${bar.title}: ${range(bar)}`}
            >
              <span>{later ? `→ ${timeOf(bar.start_time)}` : `${bar.title} · ${timeOf(bar.start_time)}`}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function ConflictReview({ result, error, applying, remaining, onApply, onCancel }) {
  const keep = result?.keepTask;
  const move = result?.originalMoveTask;
  const next = result?.rescheduledTask;

  // zoom in on the two clashing blocks, with a little room on each side
  const times = [keep, move]
    .filter(Boolean)
    .flatMap((b) => [new Date(b.start_time).getTime(), new Date(b.end_time).getTime()]);
  const pad = (Math.max(...times) - Math.min(...times)) * 0.15;
  const from = Math.min(...times) - pad;
  const to = Math.max(...times) + pad;

  return (
    <div className="modal-overlay" onClick={onCancel}>
      <div
        className="conflict-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="conflict-title"
        onClick={(event) => event.stopPropagation()}
      >
        <button type="button" className="modal-close-button" onClick={onCancel} aria-label="Close">
          ×
        </button>

        <h2 id="conflict-title">Schedule conflict</h2>

        {keep && move ? (
          <>
            <p className="conflict-subtitle">
              Two study blocks overlap on <strong>{dayOf(move.start_time)}</strong>.
              {remaining > 1 && ` ${remaining - 1} more after this one.`}
            </p>

            <Timeline
              label="Now"
              from={from}
              to={to}
              bars={[
                { ...keep, key: "keep", kind: "keep", lane: 0 },
                { ...move, key: "move", kind: "clash", lane: 1 },
              ]}
            />

            {next && (
              <Timeline
                label="After"
                from={from}
                to={to}
                bars={[
                  { ...keep, key: "keep", kind: "keep", lane: 0 },
                  { ...move, ...next, key: "moved", kind: "moved", lane: 1 },
                ]}
              />
            )}

            <div className="conflict-timeline-scale">
              <span>{timeOf(new Date(from).toISOString())}</span>
              <span>{timeOf(new Date(to).toISOString())}</span>
            </div>

            <ul className="conflict-changes">
              <li>
                <span className="conflict-tag conflict-tag--keep">Stays</span>
                <strong>{keep.title}</strong> · {range(keep)}
                {result.keepTaskScore != null && (
                  <span className="conflict-score">priority {result.keepTaskScore}</span>
                )}
              </li>
              <li>
                <span className="conflict-tag conflict-tag--moved">Moves</span>
                <strong>{move.title}</strong> · {range(move)}
                {next ? <> → <strong>{range(next)}</strong></> : " (no free slot found)"}
                {result.moveTaskScore != null && (
                  <span className="conflict-score">priority {result.moveTaskScore}</span>
                )}
              </li>
            </ul>

            {result.reason && <p className="conflict-reason">Why: {result.reason}.</p>}
          </>
        ) : (
          <p className="conflict-subtitle">Looking for a conflict...</p>
        )}

        {error && (
          <p className="conflict-error" role="alert">
            {error}
          </p>
        )}

        <div className="conflict-actions">
          <button type="button" className="conflict-cancel" onClick={onCancel}>
            Cancel
          </button>
          <button
            type="button"
            className="conflict-apply"
            onClick={onApply}
            disabled={!next || applying}
          >
            {applying ? "Applying..." : "Apply change"}
          </button>
        </div>
      </div>
    </div>
  );
}
