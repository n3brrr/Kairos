import { Link } from "wouter";
import { toSearch, VIEWS, type ViewState } from "../../lib/boardView";
import { projectPath } from "../../lib/paths";
import { messages } from "../../messages";

const { views } = messages.kanban;

/** Board, Table or By agent: a link each, so the address holds the choice. */
export function ViewTabs({ projectId, state }: { projectId: string; state: ViewState }) {
  return (
    <nav className="view-tabs" aria-label={views.label}>
      {VIEWS.map((view) => {
        const search = toSearch({ ...state, view });
        return (
          <Link
            key={view}
            href={`${projectPath(projectId)}${search ? `?${search}` : ""}`}
            replace
            aria-current={view === state.view ? "page" : undefined}
          >
            {views[view]}
          </Link>
        );
      })}
    </nav>
  );
}
