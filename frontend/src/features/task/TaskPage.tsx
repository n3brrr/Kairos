import { Link } from "wouter";
import { useEpics, useProjects, useTasks, useUpdateTask } from "../../api/queries";
import type { components } from "../../api/schema";
import { shortId } from "../../lib/format";
import { projectPath } from "../../lib/paths";
import { messages } from "../../messages";
import { Ribbon } from "../../ui/dots/Ribbon";
import { Panel } from "../../ui/Panel";
import { EpicTree } from "../shell/EpicTree";
import { Loaded } from "../shell/Loaded";
import { NotFound } from "../shell/NotFound";
import { Comments } from "./Comments";
import { Criteria } from "./Criteria";
import { EditableField } from "./EditableField";
import { History } from "./History";
import { Properties } from "./Properties";
import { RequestBanner } from "./RequestBanner";
import { Subtasks } from "./Subtasks";
import { TaskMenu } from "./TaskMenu";
import "../dashboard/dashboard.css";
import "./task.css";

type Task = components["schemas"]["TaskResponse"];

const { task: words, shell } = messages;

/** `/kanban/:projectId/tasks/:taskId`. A task of another project is not found here. */
export function TaskPage({ projectId, taskId }: { projectId: string; taskId: string }) {
  const tasks = useTasks();
  return (
    <Loaded query={tasks}>
      {(all) => {
        const task = all.find((candidate) => candidate.id === taskId);
        if (!task || task.project_id !== projectId) return <NotFound />;
        return <TaskView key={task.id} task={task} all={all} />;
      }}
    </Loaded>
  );
}

function TaskView({ task, all }: { task: Task; all: readonly Task[] }) {
  const project = useProjects().data?.find((candidate) => candidate.id === task.project_id);
  const epics = useEpics().data?.filter((epic) => epic.project_id === task.project_id) ?? [];
  const update = useUpdateTask();
  const board = projectPath(task.project_id);
  return (
    <div className="task-page">
      <div className="page-bar">
        <nav aria-label={shell.breadcrumb}>
          <ol className="crumbs">
            <li>
              <Link href="/kanban">{messages.tabs.kanban}</Link>
            </li>
            <li>
              <Link href={board} title={project?.title ?? task.project_id}>
                {project?.title ?? shortId(task.project_id)}
              </Link>
            </li>
            <li>
              <span className="mono" title={task.id} aria-current="page">
                {shortId(task.id)}
              </span>
            </li>
          </ol>
        </nav>
        <div className="page-actions">
          <Link href={board} className="btn ghost">
            {words.back}
          </Link>
          <TaskMenu task={task} />
        </div>
      </div>
      <RequestBanner task={task} all={all} />
      <header className="page-title task-title">
        <span className="mono sub">{`${task.id} · ${messages.kanban.types[task.type as keyof typeof messages.kanban.types] ?? task.type}`}</span>
        <div className="title-line">
          <EditableField<string>
            label={words.titleLabel}
            initial={task.title}
            read={<h1 title={task.title}>{task.title}</h1>}
            edit={(draft, change, id) => (
              <input
                id={id}
                className="field title-field"
                aria-label={words.titleLabel}
                value={draft}
                onChange={(event) => change(event.target.value)}
              />
            )}
            save={async (draft, opened) => {
              if (draft !== opened) await update(task.id, { title: draft });
            }}
          />
          <Ribbon />
        </div>
      </header>
      <div className="dash-columns">
        <article className="dash-column">
          <Properties task={task} all={all} epics={epics} />
          <Panel title={words.descriptionLabel}>
            <EditableField<string>
              block
              label={words.descriptionLabel}
              initial={task.description}
              read={
                task.description ? (
                  <p className="prose">{task.description}</p>
                ) : (
                  <p className="muted">{words.noDescription}</p>
                )
              }
              edit={(draft, change, id) => (
                <textarea
                  id={id}
                  className="field"
                  rows={6}
                  aria-label={words.descriptionLabel}
                  value={draft}
                  onChange={(event) => change(event.target.value)}
                />
              )}
              save={async (draft, opened) => {
                if (draft !== opened) await update(task.id, { description: draft });
              }}
            />
          </Panel>
          <Criteria task={task} />
          {task.delivery_summary && (
            <Panel title={words.deliverySummary}>
              <p className="prose">{task.delivery_summary}</p>
            </Panel>
          )}
          <Subtasks task={task} />
          <Comments taskId={task.id} />
        </article>
        <div className="dash-column task-side">
          <History taskId={task.id} />
          <EpicTree projectId={task.project_id} taskId={task.id} />
        </div>
      </div>
    </div>
  );
}
