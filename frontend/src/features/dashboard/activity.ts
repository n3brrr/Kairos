/** What the agents did lately, read off the event log. Wording only: it decides nothing. */
import type { components } from "../../api/schema";
import { shortId } from "../../lib/format";
import { messages } from "../../messages";

type Schemas = components["schemas"];
type Event = Schemas["EventResponse"];
type Task = Schemas["TaskResponse"];

export type ActivityRow = {
  seq: number;
  at: string;
  who: string;
  /** The owner has no profile: their own line carries a person, not initials. */
  byOwner: boolean;
  /** The whole sentence; `lead` and `tail` are what stands around the id in it. */
  text: string;
  lead: string;
  tail: string;
  entity: string;
  /** Only when the entity is a task on the board. */
  taskId: string | null;
  detail: string;
};

const SHOWN = 5;
const { activity: words } = messages.dashboard;

const list = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];

// A request already stands under "Needs you", and an idea under "Proposed tasks".
function counts(event: Event, task: Task | undefined): boolean {
  if (event.type === "gate_overridden") return true;
  if (event.actor_kind !== "agent" && event.actor_kind !== "orchestrator") return false;
  const asks = ["approval_requested", "project_proposed", "access_requested"];
  if (asks.includes(event.type)) return false;
  return !(event.type === "item_created" && task?.status === "proposed");
}

function sentence(event: Event): string[] {
  const who = event.actor_id;
  const { payload } = event;
  const named = (value: unknown) => shortId(String(value));
  switch (event.type) {
    case "item_created":
      return payload.kind === "epic" ? words.createdEpic(who) : words.created(who);
    case "assigned":
      return words.assigned(who, named(payload.agent));
    case "unassigned":
      return words.unassigned(who, named(payload.agent));
    case "comment_added":
      return words.commented(who);
    case "dependency_added":
      return words.waits(who, named(payload.blocker));
    case "dependency_removed":
      return words.stopsWaiting(who, named(payload.blocker));
    case "subtask_added":
      return words.subtaskAdded(who);
    case "subtask_status_changed":
      return words.subtaskMoved(who);
    case "agent_registered":
      return words.registered(who);
    case "gate_overridden":
      return words.overrode(list(payload.gates).length);
    case "status_changed": {
      if (payload.to === "in_review") return words.review(who);
      if (payload.to === "in_progress") return words.started(who);
      const to = String(payload.to);
      return Object.hasOwn(messages.statuses, to)
        ? words.moved(who, to as Schemas["Status"])
        : words.other(who, event.type);
    }
    case "evidence_attached":
      return words.evidence(who);
    case "fields_updated":
      return list(payload.fields).includes("delivery_summary")
        ? words.summary(who)
        : words.edited(who);
    default:
      return words.other(who, event.type);
  }
}

export function activityRows(events: readonly Event[], tasks: readonly Task[]): ActivityRow[] {
  const known = new Map(tasks.map((task) => [task.id, task]));
  return events
    .filter((event) => counts(event, known.get(event.entity_id)))
    .sort((a, b) => b.seq - a.seq)
    .slice(0, SHOWN)
    .map((event) => {
      const task = known.get(event.entity_id);
      const [lead = "", tail = ""] = sentence(event);
      const overridden = event.type === "gate_overridden";
      return {
        seq: event.seq,
        at: event.at,
        who: event.actor_id,
        byOwner: overridden,
        text: `${lead}${shortId(event.entity_id)}${tail}`,
        lead,
        tail,
        entity: event.entity_id,
        taskId: task ? task.id : null,
        detail: [
          task?.title ??
            (typeof event.payload.title === "string" ? event.payload.title : undefined),
          overridden && list(event.payload.gates).join(", "),
          overridden && event.reason && `“${event.reason}”`,
        ]
          .filter(Boolean)
          .join(" · "),
      };
    });
}
