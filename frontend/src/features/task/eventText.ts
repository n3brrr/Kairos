import type { components } from "../../api/schema";
import { messages } from "../../messages";

type Event = components["schemas"]["EventResponse"];

const { history: words } = messages.task;

/** The line an event gets in a task's history: who did what, and through whom. */
export function eventText(event: Event): string {
  const actor = event.actor_kind === "owner" ? words.you : event.actor_id;
  const who = event.via ? words.via(actor, event.via) : actor;
  return words.sentence(event.type, who, event.payload);
}

/** A hash as the history shows it: the first four characters, an ellipsis and the last two. */
export function shortHash(hash: string): string {
  return `${hash.slice(0, 4)}…${hash.slice(-2)}`;
}
