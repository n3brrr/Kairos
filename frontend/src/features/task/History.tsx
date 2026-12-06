import { useHistory, useHistoryCheck } from "../../api/queries";
import { timeAgo } from "../../lib/format";
import { useNow } from "../../lib/useNow";
import { messages } from "../../messages";
import { Icon } from "../../ui/Icon";
import { eventText, shortHash } from "./eventText";

const { history: words } = messages.task;

function Chain() {
  const query = useHistoryCheck();
  const check = query.data;
  // When the check cannot be read, nothing is claimed either way: not even an older answer.
  if (!check || query.isError) return null;
  return check.ok ? (
    <span className="chain ok">
      <Icon name="shield" size={13} stroke={2} />
      {words.verified}
    </span>
  ) : (
    <span className="chain broken" role="alert">
      <Icon name="alert" size={13} stroke={2} />
      {words.broken(check.broken_at ?? 0)}
    </span>
  );
}

export function History({ taskId }: { taskId: string }) {
  const history = useHistory(taskId, true, true);
  const now = useNow();
  // Newest first, whatever order the server answers in.
  const events = [...(history.data ?? [])].sort((a, b) => b.seq - a.seq);
  return (
    <aside className="history surface" aria-label={words.title}>
      <div className="history-head">
        <h2>{words.title}</h2>
        <Chain />
      </div>
      {history.data === undefined ? (
        <p className="muted">{history.isError ? words.failed : messages.loading}</p>
      ) : events.length === 0 ? (
        <p className="muted">{words.none}</p>
      ) : (
        <ol className="events">
          {events.map((event) => (
            <li key={event.seq} className="event" data-type={event.type}>
              <span className="event-dot" aria-hidden="true" />
              <div>
                <span className="event-text">{eventText(event)}</span>
                <span className="event-stamp mono">
                  {words.stamp(event.seq, shortHash(event.hash), timeAgo(event.at, now))}
                </span>
              </div>
            </li>
          ))}
        </ol>
      )}
      <p className="muted small">{words.note}</p>
    </aside>
  );
}
