import { Link } from "wouter";
import { useTasks } from "../../api/queries";
import { shortId, timeAgo } from "../../lib/format";
import { taskPath } from "../../lib/paths";
import { useNow } from "../../lib/useNow";
import { messages } from "../../messages";
import { Avatar } from "../../ui/Avatar";
import { Icon } from "../../ui/Icon";
import { activityRows } from "./activity";
import { Block } from "./Block";
import { useRecentEvents } from "./lists";

const { activity: words } = messages.dashboard;

export function ActivityCard() {
  const events = useRecentEvents();
  const tasks = useTasks();
  const now = useNow();
  const rows = activityRows(events.data ?? [], tasks.data ?? []);
  return (
    <Block id="activity" title={words.title} note={words.note} queries={[events, tasks]}>
      {() =>
        rows.length === 0 ? (
          <p className="muted">{words.none}</p>
        ) : (
          <ol className="rows feed">
            {rows.map((row) => {
              const task = tasks.data?.find((candidate) => candidate.id === row.taskId);
              return (
                <li key={row.seq}>
                  {row.byOwner ? (
                    <span className="avatar" role="img" aria-label={words.you} title={words.you}>
                      <Icon name="person" />
                    </span>
                  ) : (
                    <Avatar id={row.who} />
                  )}
                  <span className="what">
                    <span>
                      {row.lead}
                      {task ? (
                        <Link href={taskPath(task)} className="mono" title={row.entity}>
                          {shortId(row.entity)}
                        </Link>
                      ) : (
                        <span className="mono" title={row.entity}>
                          {shortId(row.entity)}
                        </span>
                      )}
                      {row.tail}
                    </span>
                    {row.detail && (
                      <span className="sub clamp" title={row.detail}>
                        {row.detail}
                      </span>
                    )}
                  </span>
                  <time dateTime={row.at}>{timeAgo(row.at, now)}</time>
                </li>
              );
            })}
          </ol>
        )
      }
    </Block>
  );
}
