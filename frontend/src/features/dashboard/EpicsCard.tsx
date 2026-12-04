import { Link } from "wouter";
import { openBlockers, statusesOf } from "../../api/blockers";
import { STATUS_ORDER, useEpics, useProjects, useTasks } from "../../api/queries";
import { DEFAULT_VIEW, NO_FILTER, toSearch } from "../../lib/boardView";
import { shortId } from "../../lib/format";
import { projectPath } from "../../lib/paths";
import { messages } from "../../messages";
import { Block } from "./Block";
import { Few } from "./TaskLine";

const { dashboard } = messages;
const words = dashboard.epics;
const SHOWN = 5;

export function EpicsCard() {
  const epics = useEpics();
  const tasks = useTasks();
  // Only for their names.
  const projects = useProjects().data ?? [];
  const statuses = statusesOf(tasks.data ?? []);
  const rows = (epics.data ?? []).map((epic) => {
    const children = (tasks.data ?? []).filter(
      (task) => task.parent_id === epic.id && task.status !== "cancelled",
    );
    const done = children.filter((task) => task.status === "done").length;
    const byStatus = STATUS_ORDER.filter((status) => status !== "done").flatMap((status) => {
      const here = children.filter((task) => task.status === status);
      const stuck = here.filter((task) => openBlockers(task, statuses).length > 0).length;
      const text = `${here.length} ${messages.statuses[status].toLowerCase()}`;
      return here.length > 0 ? [stuck > 0 ? text + words.blocked(stuck) : text] : [];
    });
    const project = projects.find((candidate) => candidate.id === epic.project_id);
    return {
      epic,
      done,
      total: children.length,
      detail: [project?.title ?? shortId(epic.project_id), ...byStatus].join(" · "),
    };
  });
  const unfinished = rows.filter((row) => row.total === 0 || row.done < row.total);
  return (
    <Block id="epics" title={words.title} queries={[epics, tasks]}>
      {() => {
        if (unfinished.length === 0) {
          return <p className="muted">{rows.length === 0 ? words.none : words.allDone}</p>;
        }
        return (
          <Few items={unfinished} limit={SHOWN}>
            {({ epic, done, total, detail }) => {
              const filtered = { ...DEFAULT_VIEW, filter: { ...NO_FILTER, epic: [epic.id] } };
              return (
                <li key={epic.id}>
                  <div className="line spread">
                    <Link
                      className="truncate"
                      href={`${projectPath(epic.project_id)}?${toSearch(filtered)}`}
                      title={epic.title}
                    >
                      {epic.title}
                    </Link>
                    <span className="sub">{words.done(done, total)}</span>
                  </div>
                  <span className="sub truncate" title={detail}>
                    {detail}
                  </span>
                </li>
              );
            }}
          </Few>
        );
      }}
    </Block>
  );
}
