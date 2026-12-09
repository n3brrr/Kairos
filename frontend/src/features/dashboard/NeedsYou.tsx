import { useEffect, useRef, useState } from "react";
import { pendingCount } from "../../api/derive";
import {
  useAccessRequests,
  useApprovals,
  useProjects,
  useProposals,
  useResolveAccess,
  useResolveApproval,
  useResolveProposal,
  useTasks,
} from "../../api/queries";
import { shortId } from "../../lib/format";
import { prefersReducedMotion } from "../../lib/motion";
import { messages } from "../../messages";
import { burst } from "../../ui/dots/burst";
import { useToast } from "../../ui/Toast";
import { AccessItem } from "./AccessItem";
import { ApprovalItem } from "./ApprovalItem";
import { Block } from "./Block";
import { ConfirmCancel } from "./ConfirmCancel";
import { type Decision, decisions } from "./decisions";
import { headId } from "./headId";
import type { Opening } from "./Item";
import { ProposalItem } from "./ProposalItem";
import { RejectNote } from "./RejectNote";
import { requestAnchor, type Target } from "./reveal";
import { useActions } from "./useActions";
import { useHeldOrder } from "./useHeldOrder";
import { useLanding } from "./useLanding";
import { useSettle } from "./useSettle";
import { Verdict } from "./Verdict";

const { dashboard } = messages;
const words = dashboard.needs;
const SHOWN = 5;
// As long as the leaving animation in `dashboard.css`.
const LEAVE_MS = 360;
const SHAKE_MS = 360;
type Filter = keyof typeof words.filters;
const FILTERS = Object.keys(words.filters) as Filter[];

export function NeedsYou({ target }: { target: Target | null }) {
  const approvals = useApprovals();
  const proposals = useProposals();
  const access = useAccessRequests();
  // Titles, priorities and names: the list stands without them.
  const tasks = useTasks();
  const projects = useProjects();
  const [filter, setFilter] = useState<Filter>("all");
  const [all, setAll] = useState(false);
  const handled = useRef(0);
  // By request, not by place: a poll that reorders the list leaves each one as it was.
  const actions = useActions<Decision>();
  const toast = useToast();
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const [shaking, setShaking] = useState<ReadonlySet<string>>(new Set());
  // A request the server took leaves when its animation is over and the lists no longer have it
  // (or have been read again and still do): never before, or it would come back for a moment.
  const leaves = useRef(new Map<string, { at: number; slid: boolean; refreshed: boolean }>());
  const [, setTicks] = useState(0);
  const clearShake = (key: string) =>
    setShaking((last) => {
      const next = new Set(last);
      next.delete(key);
      return next;
    });
  const opening = (key: string): Opening => ({
    fx: actions.leaving(key) ? "leave" : shaking.has(key) ? "shake" : undefined,
    open: opened.has(key),
    onToggle: () =>
      setOpened((last) => {
        const next = new Set(last);
        if (!next.delete(key)) next.add(key);
        return next;
      }),
  });

  const resolveApproval = useResolveApproval();
  const resolveProposal = useResolveProposal();
  const resolveAccess = useResolveAccess();
  const [asking, setAsking] = useState<{ what: "cancel" | "reject"; on: Decision } | null>(null);

  // By request, so that a refused or reopened rejection still has its words.
  const drafts = useRef(new Map<string, string>());
  const land = useLanding("needs");
  const settle = useSettle();

  const live = decisions(
    approvals.data ?? [],
    proposals.data ?? [],
    tasks.data ?? [],
    access.data ?? [],
  );
  const present = new Set(live.map((one) => one.key));
  useEffect(() => {
    for (const [key, leave] of leaves.current) {
      if (!leave.slid || !(leave.refreshed || !present.has(key))) continue;
      leaves.current.delete(key);
      actions.endLeaving(key);
      land(leave.at);
    }
  });
  const held = useHeldOrder(actions.withRefused(live), asking !== null);
  const every = held.items;
  // A task cannot be approved blind: what it holds up and what it delivered are in that list.
  const onTask = (one: Decision) => one.kind !== "project" && one.kind !== "access";
  const unread = (one: Decision) => onTask(one) && tasks.data === undefined;

  async function resolve(one: Decision, approve: boolean, note?: string) {
    const body = note === undefined ? { approve } : { approve, note };
    const at = found.findIndex((other) => other.key === one.key);
    clearShake(one.key);
    const taken = await settle.hold(() =>
      actions.run(
        one,
        every.findIndex((other) => other.key === one.key),
        approve ? words.act.notApproved : words.act.notRejected,
        () => {
          if (one.kind === "project") return resolveProposal(one.proposal.id, body);
          if (one.kind === "access") return resolveAccess(one.access.id, body);
          return resolveApproval(one.subject, body);
        },
        // The server has taken it: only now does anything celebrate.
        () => {
          drafts.current.delete(one.key);
          const tone = approve ? "ok" : "error";
          toast.show(
            (approve ? words.act.approved : words.act.rejected)(shortId(one.subject)),
            tone,
          );
          const origin = document.getElementById(headId(one.key))?.closest("article");
          const where = origin?.querySelector<HTMLElement>(".req-actions") ?? origin;
          if (where) burst(where as HTMLElement, tone);
          const leave = { at, slid: false, refreshed: false };
          leaves.current.set(one.key, leave);
          setTimeout(
            () => {
              leave.slid = true;
              setTicks((last) => last + 1);
            },
            prefersReducedMotion() ? 0 : LEAVE_MS,
          );
        },
      ),
    );
    const leave = leaves.current.get(one.key);
    if (leave) {
      leave.refreshed = true;
      setTicks((last) => last + 1);
    }
    if (!taken && !prefersReducedMotion()) {
      setShaking((last) => new Set(last).add(one.key));
      setTimeout(() => clearShake(one.key), SHAKE_MS);
    }
  }

  const buttons = (one: Decision) => {
    const busy = actions.busy(one.key) || actions.leaving(one.key);
    const blind = unread(one);
    // `aria-disabled`, not `disabled`: the focus stays on the button while the server answers.
    return (
      <Verdict
        failure={actions.failure(one.key)}
        gone={!present.has(one.key) && !actions.leaving(one.key)}
        onDismiss={() => {
          actions.dismiss(one.key);
          land(found.findIndex((other) => other.key === one.key));
        }}
      >
        <button
          type="button"
          className="btn small"
          aria-disabled={busy || undefined}
          aria-describedby={headId(one.key)}
          onClick={() => !busy && setAsking({ what: "reject", on: one })}
        >
          {words.act.reject}
        </button>
        <button
          type="button"
          className={`btn small ${one.kind === "cancellation" ? "danger" : "primary"}`}
          aria-disabled={busy || blind || (one.kind !== "cancellation" && settle.busy) || undefined}
          aria-describedby={headId(one.key)}
          onClick={() => {
            if (busy || blind) return;
            if (one.kind === "cancellation") setAsking({ what: "cancel", on: one });
            else if (settle.settled()) void resolve(one, true);
          }}
        >
          {one.kind === "cancellation" ? words.act.approveCancel : words.act.approve}
        </button>
      </Verdict>
    );
  };

  /** A confirmed dialog: nothing is sent when the request it named is no longer the one waiting. */
  function confirmed(on: Decision, approve: boolean, note?: string) {
    setAsking(null);
    settle.unsettle();
    if (present.has(on.key)) return void resolve(on, approve, note);
    const refusal = approve ? words.act.notApproved : words.act.notRejected;
    actions.refuse(on, found.length, refusal(words.act.changed));
  }

  const unreadNote = (one: Decision) =>
    unread(one) ? (
      <p className="req-unread">
        {tasks.isError ? words.unread : words.reading}
        {tasks.isError && (
          <button type="button" className="btn small" onClick={() => void tasks.refetch()}>
            {dashboard.retry}
          </button>
        )}
      </p>
    ) : undefined;

  const found = every.filter((one) => filter === "all" || one.kind === filter);
  const shown = all ? found : found.slice(0, SHOWN);
  const first = (taskId: string) => every.find((one) => onTask(one) && one.subject === taskId);

  // A jump from a side card: show every request, past the limit if need be, then go there once.
  useEffect(() => {
    if (!target || handled.current === target.n) return;
    const wanted = first(target.taskId);
    if (!wanted) return;
    if (filter !== "all") return setFilter("all");
    if (!shown.includes(wanted)) return setAll(true);
    const item = document.getElementById(requestAnchor(target.taskId));
    item?.scrollIntoView?.({ block: "nearest" });
    item?.focus();
    handled.current = target.n;
  });

  const projectOf = (one: Decision) => {
    if (one.kind === "access") return undefined;
    const id = one.kind === "project" ? one.subject : one.task?.project_id;
    return projects.data?.find((project) => project.id === id);
  };
  const listFor = (kind: Filter) => {
    if (kind === "project") return proposals;
    return kind === "access" ? access : approvals;
  };
  // "Nothing" only when every list answered and every one is empty.
  const nothing =
    approvals.data?.length === 0 &&
    proposals.data?.length === 0 &&
    access.data?.length === 0 &&
    every.length === 0;

  return (
    <>
      <Block
        id="needs"
        title={dashboard.needsYou}
        count={
          <span className="block-count">
            {pendingCount(approvals.data ?? [], proposals.data ?? [], access.data ?? [])}
          </span>
        }
        queries={[approvals, proposals, access]}
        partial
      >
        {() =>
          nothing ? (
            <p className="muted">{words.none}</p>
          ) : (
            <>
              {/* biome-ignore lint/a11y/useSemanticElements: a fieldset is for form fields. */}
              <div className="seg" role="group" aria-label={words.filterLabel}>
                {FILTERS.map((one) => (
                  <button
                    key={one}
                    type="button"
                    aria-pressed={filter === one}
                    onClick={() => setFilter(one)}
                  >
                    {words.filters[one]}
                  </button>
                ))}
              </div>
              {filter !== "all" && found.length === 0 && listFor(filter).data !== undefined && (
                <p className="muted">{words.noneOf[filter]}</p>
              )}
              <div className="reqs" {...held.holds}>
                {shown.map((one) =>
                  one.kind === "access" ? (
                    <AccessItem
                      key={one.key}
                      decision={one}
                      actions={buttons(one)}
                      {...opening(one.key)}
                    />
                  ) : one.kind === "project" ? (
                    <ProposalItem
                      key={one.key}
                      decision={one}
                      project={projectOf(one)}
                      actions={buttons(one)}
                      {...opening(one.key)}
                    />
                  ) : (
                    <ApprovalItem
                      key={one.key}
                      decision={one}
                      anchor={
                        first(one.subject)?.key === one.key ? requestAnchor(one.subject) : undefined
                      }
                      project={projectOf(one)}
                      actions={buttons(one)}
                      unread={unreadNote(one)}
                      {...opening(one.key)}
                    />
                  ),
                )}
              </div>
              {found.length > shown.length && (
                <button
                  type="button"
                  className="btn small"
                  onClick={() => {
                    setAll(true);
                    land(SHOWN);
                  }}
                >
                  {dashboard.more(found.length - shown.length)}
                </button>
              )}
            </>
          )
        }
      </Block>
      {asking?.what === "cancel" && asking.on.kind === "cancellation" && (
        <ConfirmCancel
          id={asking.on.subject}
          title={asking.on.task?.title ?? ""}
          holds={asking.on.holds}
          onClose={() => setAsking(null)}
          onConfirm={() => confirmed(asking.on, true)}
        />
      )}
      {asking?.what === "reject" && (
        <RejectNote
          title={words.act.rejectTitle[asking.on.kind](shortId(asking.on.subject))}
          initial={drafts.current.get(asking.on.key)}
          onCancel={() => setAsking(null)}
          onConfirm={(note) => {
            drafts.current.set(asking.on.key, note);
            confirmed(asking.on, false, note);
          }}
        />
      )}
    </>
  );
}
