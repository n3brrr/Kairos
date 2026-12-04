import { unstarted } from "../../api/derive";
import { useProjects, useTasks } from "../../api/queries";
import type { components } from "../../api/schema";
import { messages } from "../../messages";
import { Block } from "./Block";
import { Few, TaskLine } from "./TaskLine";

type Task = components["schemas"]["TaskResponse"];

const { dashboard } = messages;
const words = dashboard.unstartedCard;
const SHOWN = 3;

export function UnstartedCard() {
  const tasks = useTasks();
  // Only to say a project is paused: the card stands without them.
  const projects = useProjects().data ?? [];
  const found = unstarted(tasks.data ?? []);
  const group = (title: string, items: readonly Task[]) => (
    <>
      <h3 className="group-head">
        <span>{title}</span>
        <span>{items.length}</span>
      </h3>
      {items.length === 0 ? (
        <p className="muted">{words.none}</p>
      ) : (
        <Few items={items} limit={SHOWN}>
          {(task) => {
            const project = projects.find((candidate) => candidate.id === task.project_id);
            return (
              <li key={task.id}>
                <TaskLine task={task} />
                {project?.status === "paused" && (
                  <span className="sub truncate">{words.paused(project.title)}</span>
                )}
              </li>
            );
          }}
        </Few>
      )}
    </>
  );
  return (
    <Block id="unstarted" title={words.title} note={words.note} queries={[tasks]}>
      {() => (
        <>
          {group(words.noCriteria, found.noCriteria)}
          {group(words.ready, found.readyUnassigned)}
        </>
      )}
    </Block>
  );
}
