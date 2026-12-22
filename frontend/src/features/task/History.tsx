import { useHistory, useHistoryCheck } from "../../api/queries";
import type { components } from "../../api/schema";
import { timeAgo } from "../../lib/format";
import { useNow } from "../../lib/useNow";
import { messages } from "../../messages";
import { Icon } from "../../ui/Icon";
import { Panel } from "../../ui/Panel";
import { eventText, shortHash } from "./eventText";

type Event = components["schemas"]["EventResponse"];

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

/** A move is drawn as the status it reached; everything else is a plain ring. */
const mark = (event: Event): string =>
  event.type === "status_changed" && typeof event.payload.to === "string"
    ? `sd ${event.payload.to}`
    : "sd plain";

export function History({ taskId }: { taskId: string }) {
  const history = useHistory(taskId, true, true);
  const now = useNow();
  // Newest first, whatever order the server answers in.
  const events = [...(history.data ?? [])].sort((a, b) => b.seq - a.seq);
  return (
    <Panel as="aside" title={words.title} note={<Chain />}>
      {history.data === undefined ? (
        <p className="muted">{history.isError ? words.failed : messages.loading}</p>
      ) : events.length === 0 ? (
        <p className="muted">{words.none}</p>
      ) : (
        <ol
          className="rows feed timeline"
          aria-label={words.title}
          // biome-ignore lint/a11y/noNoninteractiveTabindex: it scrolls, and holds nothing to focus.
          tabIndex={0}
        >
          {events.map((event) => (
            <li key={event.seq}>
              <span className={mark(event)} aria-hidden="true" />
              <div className="what">
                <span className="event-text">{eventText(event)}</span>
                <span className="sub mono">{words.stamp(event.seq, shortHash(event.hash))}</span>
              </div>
              <time dateTime={event.at}>{timeAgo(event.at, now)}</time>
            </li>
          ))}
        </ol>
      )}
      <p className="sub">{words.note}</p>
    </Panel>
  );
}
