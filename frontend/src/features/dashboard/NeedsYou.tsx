import { useEffect, useRef, useState } from "react";
import { pendingCount } from "../../api/derive";
import { useApprovals, useProjects, useProposals, useTasks } from "../../api/queries";
import { messages } from "../../messages";
import { ApprovalItem } from "./ApprovalItem";
import { Block } from "./Block";
import { type Decision, decisions } from "./decisions";
import { ProposalItem } from "./ProposalItem";
import { requestAnchor, type Target } from "./reveal";

const { dashboard } = messages;
const words = dashboard.needs;
const SHOWN = 5;
type Filter = keyof typeof words.filters;
const FILTERS = Object.keys(words.filters) as Filter[];

export function NeedsYou({ target }: { target: Target | null }) {
  const approvals = useApprovals();
  const proposals = useProposals();
  // Titles, priorities and names: the list stands without them.
  const tasks = useTasks();
  const projects = useProjects();
  const [filter, setFilter] = useState<Filter>("all");
  const [all, setAll] = useState(false);
  const handled = useRef(0);
  // By request, not by place: a poll that reorders the list leaves each one as it was.
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const opening = (key: string) => ({
    open: opened.has(key),
    onToggle: () =>
      setOpened((last) => {
        const next = new Set(last);
        if (!next.delete(key)) next.add(key);
        return next;
      }),
  });

  const every = decisions(approvals.data ?? [], proposals.data ?? [], tasks.data ?? []);
  const found = every.filter((one) => filter === "all" || one.kind === filter);
  const shown = all ? found : found.slice(0, SHOWN);
  const first = (taskId: string) =>
    every.find((one) => one.kind !== "project" && one.subject === taskId);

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
    const id = one.kind === "project" ? one.subject : one.task?.project_id;
    return projects.data?.find((project) => project.id === id);
  };
  // "Nothing" only when both lists answered and both are empty.
  const nothing = approvals.data?.length === 0 && proposals.data?.length === 0;

  return (
    <Block
      id="needs"
      title={dashboard.needsYou}
      count={
        <span className="block-count">
          {pendingCount(approvals.data ?? [], proposals.data ?? [])}
        </span>
      }
      queries={[approvals, proposals]}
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
            {filter !== "all" && found.length === 0 && (
              <p className="muted">{words.noneOf[filter]}</p>
            )}
            <div className="reqs">
              {shown.map((one) =>
                one.kind === "project" ? (
                  <ProposalItem
                    key={one.key}
                    decision={one}
                    project={projectOf(one)}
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
                    {...opening(one.key)}
                  />
                ),
              )}
            </div>
            {found.length > shown.length && (
              <button type="button" className="btn small" onClick={() => setAll(true)}>
                {dashboard.more(found.length - shown.length)}
              </button>
            )}
          </>
        )
      }
    </Block>
  );
}
