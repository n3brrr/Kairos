import { Link } from "wouter";
import { agentActivity, queueUsed } from "../../api/derive";
import type { components } from "../../api/schema";
import { duration, shortId } from "../../lib/format";
import { taskPath } from "../../lib/paths";
import { useNow } from "../../lib/useNow";
import { messages } from "../../messages";
import { Avatar } from "../../ui/Avatar";
import { Id, StatusChip } from "../../ui/chips";
import { Meter } from "../../ui/Meter";

type Schemas = components["schemas"];

const { agentsPage: words, noValue } = messages;

const None = () => <span className="none">{noValue}</span>;

function Slots({ used, limit }: { used: number; limit: number }) {
  return (
    <>
      <Meter done={used} total={limit} label={words.slotsLabel(used, limit)} />
      <span className="sub">{words.slots(used, limit)}</span>
    </>
  );
}

/** One profile's row: what it carries now, derived from the tasks. */
export function AgentWork({
  profile,
  tasks,
}: {
  profile: Schemas["AgentResponse"];
  tasks: readonly Schemas["TaskResponse"][];
}) {
  const plans = profile.kind !== "agent";
  const now = useNow();
  const activity = agentActivity(profile.id, tasks);
  const current =
    activity.state === "working" ? tasks.find((task) => task.id === activity.taskId) : undefined;
  const review = tasks.filter((t) => t.assignee === profile.id && t.status === "in_review");
  return (
    <tr>
      <td>
        <div className="who">
          <Avatar id={profile.id} working={current !== undefined} />
          <div>
            <span className="truncate" title={profile.id}>
              {profile.id}
            </span>
            <span className="sub">{words.kind(profile.kind)}</span>
          </div>
        </div>
      </td>
      <td>
        {plans && <span className="muted">{words.plansOnly}</span>}
        {!plans && !current && <None />}
        {current && (
          <div className="current">
            <StatusChip status={current.status} label={false} />
            <Id value={current.id} />
            <Link className="truncate" href={taskPath(current)} title={current.title}>
              {current.title}
            </Link>
          </div>
        )}
      </td>
      <td>
        {plans || !current ? <None /> : current.status_since && duration(current.status_since, now)}
      </td>
      <td>
        {plans ? (
          <span className="none">{words.plans}</span>
        ) : (
          <Slots used={queueUsed(profile.id, tasks)} limit={profile.queue_limit} />
        )}
      </td>
      <td>
        {review.length === 0 ? (
          <None />
        ) : (
          <span className="mono" title={review.map((task) => task.id).join(", ")}>
            {review.map((task) => shortId(task.id)).join(", ")}
          </span>
        )}
      </td>
    </tr>
  );
}
