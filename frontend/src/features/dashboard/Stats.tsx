import type { UseQueryResult } from "@tanstack/react-query";
import { Fragment, type ReactNode } from "react";
import { Link } from "wouter";
import { blockedTasks, blockerGroups, pendingCount, slots } from "../../api/derive";
import {
  useAccessRequests,
  useAgents,
  useApprovals,
  useProposals,
  useTasks,
} from "../../api/queries";
import { shortId, timeAgo } from "../../lib/format";
import { useNow } from "../../lib/useNow";
import { messages } from "../../messages";
import { DotDigits } from "../../ui/dots/DotDigits";
import { Failed } from "./Block";
import { EVENT_CAP, useTodaysResolutions } from "./lists";

const { stats: words } = messages.dashboard;

// More places than this are only counted: the marks would be too thin to read.
const MOST_MARKS = 40;

function Stat({
  name,
  tone,
  href,
  queries,
  children,
}: {
  name: string;
  /** What the figure means, as a color: it waits (amber), is stuck (red), runs or is done. */
  tone?: "waiting" | "blocked" | "running" | "done";
  /** Where the figure leads; a figure with nowhere to go does not look clickable. */
  href?: string;
  queries: readonly UseQueryResult<unknown>[];
  children: () => ReactNode;
}) {
  const failed = queries.filter((query) => query.isError && query.data === undefined);
  const ready = queries.every((query) => query.data !== undefined);
  const body = (
    <>
      <span className="stat-label">
        {name}
        {ready && href && (
          // Down to a block of this page, or across to another one.
          <span className="stat-go" aria-hidden="true">
            {href.startsWith("#") ? "↓" : "→"}
          </span>
        )}
      </span>
      {ready && children()}
      {!ready && failed.length === 0 && <span className="placeholder" aria-busy="true" />}
    </>
  );
  let tile: ReactNode = <div className="stat-body">{body}</div>;
  if (ready && href?.startsWith("#")) {
    tile = (
      <a className="stat-body" href={href}>
        {body}
      </a>
    );
  } else if (ready && href) {
    tile = (
      <Link className="stat-body" href={href}>
        {body}
      </Link>
    );
  }
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset is for form fields.
    <div className="stat panel" data-tone={tone} role="group" aria-label={name}>
      {tile}
      {failed.length > 0 && <Failed title={name} queries={failed} />}
    </div>
  );
}

const Value = ({ children }: { children: number }) => <DotDigits value={children} />;
const Foot = ({ children }: { children: ReactNode }) => (
  <span className="stat-foot">{children}</span>
);

export function Stats() {
  const tasks = useTasks();
  const agents = useAgents();
  const approvals = useApprovals();
  const proposals = useProposals();
  const access = useAccessRequests();
  const resolutions = useTodaysResolutions();
  const now = useNow();
  return (
    <section className="stats" aria-label={words.label}>
      <Stat
        name={words.waiting}
        tone="waiting"
        href="#needs"
        queries={[approvals, proposals, access]}
      >
        {() => {
          const requests = approvals.data ?? [];
          const pending = proposals.data ?? [];
          const joining = access.data ?? [];
          const of = (kind: string) => requests.filter((request) => request.kind === kind).length;
          const asked = [...requests, ...pending, ...joining]
            .flatMap((item) => (item.requested_at ? [item.requested_at] : []))
            .sort((a, b) => Date.parse(a) - Date.parse(b));
          const parts = [
            of("delivery") > 0 && words.deliveries(of("delivery")),
            of("cancellation") > 0 && words.cancellations(of("cancellation")),
            pending.length > 0 && words.projects(pending.length),
            joining.length > 0 && words.access(joining.length),
            asked[0] && words.oldest(timeAgo(asked[0], now)),
          ].filter(Boolean);
          return (
            <>
              <Value>{pendingCount(requests, pending, joining)}</Value>
              <Foot>
                {parts.length === 0 && words.nothingWaiting}
                {parts.map((part, at) => (
                  // A line breaks between two parts, never inside one.
                  <Fragment key={String(part)}>
                    {at > 0 && " · "}
                    <span className="whole">{part}</span>
                  </Fragment>
                ))}
              </Foot>
            </>
          );
        }}
      </Stat>
      <Stat name={words.blocked} tone="blocked" href="#blocked" queries={[tasks]}>
        {() => {
          const [first] = blockerGroups(tasks.data ?? []);
          return (
            <>
              <Value>{blockedTasks(tasks.data ?? []).length}</Value>
              <Foot>
                {first
                  ? words.holdsUp(shortId(first.blocker), first.waiting.length)
                  : words.nothingBlocked}
              </Foot>
            </>
          );
        }}
      </Stat>
      <Stat name={words.running} tone="running" href="/agents" queries={[tasks, agents]}>
        {() => {
          const { used, total } = slots(agents.data ?? [], tasks.data ?? []);
          return (
            <>
              <Value>{(tasks.data ?? []).filter((t) => t.status === "in_progress").length}</Value>
              {total > 0 && total <= MOST_MARKS && (
                <span className="slots" aria-hidden="true">
                  {Array.from({ length: total }, (_, at) => (
                    // biome-ignore lint/suspicious/noArrayIndexKey: identical marks in a row.
                    <i key={at} data-on={at < used} />
                  ))}
                </span>
              )}
              <Foot>{words.slots(used, total)}</Foot>
            </>
          );
        }}
      </Stat>
      <Stat name={words.done} tone="done" queries={[tasks]}>
        {() => {
          const events = resolutions.data;
          const approved = events?.filter(
            (event) => event.payload.approved === true && event.payload.kind === "delivery",
          ).length;
          return (
            <>
              <Value>{(tasks.data ?? []).filter((t) => t.status === "done").length}</Value>
              {events && (
                <Foot>
                  {words.approvedToday(
                    events.length >= EVENT_CAP ? `${EVENT_CAP}+` : String(approved),
                  )}
                </Foot>
              )}
            </>
          );
        }}
      </Stat>
    </section>
  );
}
