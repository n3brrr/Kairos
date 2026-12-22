import { useState } from "react";
import { useLocation, useSearch } from "wouter";
import { statusesOf } from "../../api/blockers";
import { useEpics, useProjects, useTasks } from "../../api/queries";
import type { components } from "../../api/schema";
import {
  applyFilter,
  applySort,
  NO_FILTER,
  parseViewState,
  toSearch,
  type ViewState,
} from "../../lib/boardView";
import { shortId } from "../../lib/format";
import { projectPath } from "../../lib/paths";
import { messages } from "../../messages";
import { Icon } from "../../ui/Icon";
import { useToast } from "../../ui/Toast";
import { Loaded } from "../shell/Loaded";
import { NotFound } from "../shell/NotFound";
import { AgentsView } from "./AgentsView";
import { Board } from "./Board";
import { FilterMenu } from "./FilterMenu";
import { NewTaskDialog } from "./NewTaskDialog";
import { ProjectHeader } from "./ProjectHeader";
import { SortMenu } from "./SortMenu";
import { TableView } from "./TableView";
import { Updated } from "./Updated";
import { ViewTabs } from "./ViewTabs";

type Project = components["schemas"]["ProjectResponse"];

/** `/kanban/:projectId`. */
export function KanbanPage({ projectId }: { projectId: string }) {
  const projects = useProjects();
  return (
    <Loaded query={projects}>
      {(list) => {
        const project = list.find((candidate) => candidate.id === projectId);
        if (!project) return <NotFound />;
        // A new page per project: what one refused, unfolded or was typing stays with it.
        return <ProjectPage key={project.id} project={project} />;
      }}
    </Loaded>
  );
}

function ProjectPage({ project }: { project: Project }) {
  const tasks = useTasks();
  const [creating, setCreating] = useState(false);
  const toast = useToast();
  const newTask = () => setCreating(true);
  const epics = useEpics().data?.filter((epic) => epic.project_id === project.id) ?? [];
  const state = parseViewState(useSearch());
  const [, navigate] = useLocation();
  const show = (next: ViewState) => {
    const search = toSearch(next);
    navigate(`${projectPath(project.id)}${search ? `?${search}` : ""}`, { replace: true });
  };
  const inProject = tasks.data?.filter((task) => task.project_id === project.id);
  return (
    <>
      <ProjectHeader
        project={project}
        actions={
          <button type="button" className="btn primary" onClick={newTask}>
            <Icon name="plus" size={16} />
            {messages.kanban.newTask}
          </button>
        }
      />
      <div className="toolbar">
        <ViewTabs view={state.view} onChange={(view) => show({ ...state, view })} />
        <FilterMenu
          filter={state.filter}
          tasks={inProject ?? []}
          epics={epics}
          onChange={(filter) => show({ ...state, filter })}
        />
        <SortMenu sort={state.sort} onChange={(sort) => show({ ...state, sort })} />
        {tasks.dataUpdatedAt > 0 && <Updated at={tasks.dataUpdatedAt} />}
      </div>
      <Loaded query={tasks}>
        {(all) => {
          const own = all.filter((task) => task.project_id === project.id);
          const matching = applySort(applyFilter(own, state.filter, statusesOf(all)), state.sort);
          if (own.length > 0 && matching.length === 0) {
            return (
              <p className="empty">
                {messages.kanban.filter.nothing}
                <button
                  type="button"
                  className="btn ghost sm"
                  onClick={() => show({ ...state, filter: NO_FILTER })}
                >
                  {messages.kanban.filter.clear}
                </button>
              </p>
            );
          }
          // The board's empty columns say it themselves; the other two views would be blank.
          if (own.length === 0 && state.view !== "board") {
            return <p className="empty">{messages.kanban.noTasks}</p>;
          }
          if (state.view === "table") {
            return (
              <TableView
                tasks={matching}
                sort={state.sort}
                onSort={(sort) => show({ ...state, sort })}
              />
            );
          }
          if (state.view === "agents") {
            const cancelled = state.filter.status.includes("cancelled");
            const carried = matching.filter((t) => cancelled || t.status !== "cancelled");
            if (carried.length === 0) {
              return <p className="empty">{messages.kanban.onlyCancelled}</p>;
            }
            return <AgentsView tasks={carried} />;
          }
          return <Board tasks={matching} onNew={newTask} />;
        }}
      </Loaded>
      {creating && (
        <NewTaskDialog
          projectId={project.id}
          onClose={() => setCreating(false)}
          onCreated={(task) => {
            setCreating(false);
            toast.show(messages.kanban.created(shortId(task.id)), "ok");
          }}
        />
      )}
    </>
  );
}
