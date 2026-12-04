import { useRef, useState } from "react";
import { Link } from "wouter";
import { api } from "../../api/client";
import { unwrap } from "../../api/problem";
import { useProjects, useTasks } from "../../api/queries";
import type { components } from "../../api/schema";
import { shortId } from "../../lib/format";
import { taskPath } from "../../lib/paths";
import { messages } from "../../messages";
import { PriorityChip, StatusChip } from "../../ui/chips";
import { Block } from "./Block";
import { headId } from "./headId";
import { RejectNote } from "./RejectNote";
import { ShortId } from "./TaskLine";
import { useActions } from "./useActions";
import { useHeldOrder } from "./useHeldOrder";
import { useLanding } from "./useLanding";
import { useSettle } from "./useSettle";
import { Verdict } from "./Verdict";

type Schemas = components["schemas"];
type Idea = { key: string; task: Schemas["TaskResponse"] };

const { dashboard } = messages;
const words = dashboard.proposed;
const SHOWN = 3;

const move = (taskId: string, body: Schemas["MoveRequest"]) =>
  unwrap(api.POST("/api/tasks/{task_id}/move", { params: { path: { task_id: taskId } }, body }));

/** What agents suggest and the owner has not taken on yet. Not counted among what waits. */
export function ProposedCard() {
  const tasks = useTasks();
  // Only for their names.
  const projects = useProjects().data ?? [];
  const actions = useActions<Idea>();
  const [discarding, setDiscarding] = useState<Idea | null>(null);

  const live = (tasks.data ?? [])
    .filter((task) => task.status === "proposed")
    .map((task) => ({ key: task.id, task }));
  const present = new Set(live.map((idea) => idea.key));
  const drafts = useRef(new Map<string, string>());
  const [all, setAll] = useState(false);
  const [said, setSaid] = useState("");
  const land = useLanding("proposed");
  const settle = useSettle();
  const held = useHeldOrder(actions.withRefused(live), discarding !== null);
  const every = held.items;
  const shown = all ? every : every.slice(0, SHOWN);

  async function decide(idea: Idea, to: "backlog" | "cancelled", reason?: string) {
    const at = every.findIndex((other) => other.key === idea.key);
    const body = { to, expected_status: "proposed" as const, ...(reason ? { reason } : {}) };
    setSaid("");
    const refusal = to === "backlog" ? words.notAccepted : words.notDiscarded;
    const send = () => actions.run(idea, at, refusal, () => move(idea.key, body));
    if (!(await settle.hold(send))) return;
    drafts.current.delete(idea.key);
    setSaid((to === "backlog" ? words.accepted : words.discarded)(shortId(idea.key)));
    land(at);
  }

  return (
    <>
      <p role="status" className="sr-only">
        {said}
      </p>
      <Block
        id="proposed"
        title={words.title}
        count={<span className="block-count">{live.length}</span>}
        note={words.note}
        queries={[tasks]}
      >
        {() =>
          every.length === 0 ? (
            <p className="muted">{words.none}</p>
          ) : (
            <>
              <div className="reqs" {...held.holds}>
                {shown.map((idea) => {
                  const { task } = idea;
                  const project = projects.find((one) => one.id === task.project_id);
                  const busy = actions.busy(idea.key);
                  return (
                    <article
                      key={idea.key}
                      className="req"
                      tabIndex={-1}
                      aria-labelledby={headId(idea.key)}
                    >
                      <div id={headId(idea.key)} className="req-head">
                        <StatusChip status="proposed" />
                        <PriorityChip priority={task.priority} />
                        <ShortId value={task.id} />
                        <Link className="req-title" href={taskPath(task)}>
                          {task.title}
                        </Link>
                      </div>
                      <div className="req-foot">
                        <span className="req-meta">
                          {[
                            task.created_by,
                            words.criteria(task.criteria.length),
                            project?.title ?? shortId(task.project_id),
                          ].join(" · ")}
                        </span>
                        <Verdict
                          failure={actions.failure(idea.key)}
                          gone={!present.has(idea.key)}
                          onDismiss={() => {
                            actions.dismiss(idea.key);
                            land(every.findIndex((other) => other.key === idea.key));
                          }}
                        >
                          <button
                            type="button"
                            className="btn small ghost"
                            aria-disabled={busy || undefined}
                            aria-describedby={headId(idea.key)}
                            onClick={() => !busy && setDiscarding(idea)}
                          >
                            {words.discard}
                          </button>
                          <button
                            type="button"
                            className="btn small"
                            aria-disabled={busy || settle.busy || undefined}
                            aria-describedby={headId(idea.key)}
                            onClick={() =>
                              !busy && settle.settled() && void decide(idea, "backlog")
                            }
                          >
                            {words.accept}
                          </button>
                        </Verdict>
                      </div>
                    </article>
                  );
                })}
              </div>
              {every.length > shown.length && (
                <button
                  type="button"
                  className="btn small"
                  onClick={() => {
                    setAll(true);
                    land(SHOWN);
                  }}
                >
                  {dashboard.more(every.length - shown.length)}
                </button>
              )}
            </>
          )
        }
      </Block>
      {discarding && (
        <RejectNote
          title={words.discardTitle(shortId(discarding.task.id), discarding.task.title)}
          confirm={words.discard}
          label={words.reason}
          placeholder=""
          initial={drafts.current.get(discarding.key)}
          onCancel={() => setDiscarding(null)}
          onConfirm={(reason) => {
            drafts.current.set(discarding.key, reason);
            setDiscarding(null);
            settle.unsettle();
            void decide(discarding, "cancelled", reason);
          }}
        />
      )}
    </>
  );
}
