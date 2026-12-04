import { useState } from "react";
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
import { RejectNote } from "./RejectNote";
import { ShortId } from "./TaskLine";
import { useActions } from "./useActions";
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
  const every = actions.withRefused(live);

  return (
    <>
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
              <div className="reqs">
                {every.slice(0, SHOWN).map((idea) => {
                  const { task } = idea;
                  const project = projects.find((one) => one.id === task.project_id);
                  const busy = actions.busy(idea.key);
                  return (
                    <article key={idea.key} className="req">
                      <div className="req-head">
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
                          onDismiss={() => actions.dismiss(idea.key)}
                        >
                          <button
                            type="button"
                            className="btn small ghost"
                            disabled={busy}
                            onClick={() => setDiscarding(idea)}
                          >
                            {words.discard}
                          </button>
                          <button
                            type="button"
                            className="btn small"
                            disabled={busy}
                            onClick={() =>
                              void actions.run(idea, words.notAccepted, () =>
                                move(task.id, { to: "backlog", expected_status: "proposed" }),
                              )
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
              {every.length > SHOWN && (
                <p className="more">{dashboard.more(every.length - SHOWN)}</p>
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
          onCancel={() => setDiscarding(null)}
          onConfirm={(reason) => {
            void actions.run(discarding, words.notDiscarded, () =>
              move(discarding.task.id, { to: "cancelled", expected_status: "proposed", reason }),
            );
            setDiscarding(null);
          }}
        />
      )}
    </>
  );
}
