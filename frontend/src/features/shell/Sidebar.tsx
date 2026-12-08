import { type ReactNode, useId, useState } from "react";
import { Link, useLocation } from "wouter";
import { agentActivity, pendingCount } from "../../api/derive";
import {
  useAccessRequests,
  useAgents,
  useApprovals,
  useProjects,
  useProposals,
  useTasks,
} from "../../api/queries";
import { shortId } from "../../lib/format";
import { initials } from "../../lib/identity";
import { agentsPath, projectPath } from "../../lib/paths";
import { messages } from "../../messages";
import { ProjectBadge } from "../../ui/Avatar";
import { Icon, type IconName } from "../../ui/Icon";
import { EpicTree } from "./EpicTree";
import { SyncStatus } from "./SyncStatus";

const { shell } = messages;

const TABS: readonly { path: string; label: string; icon: IconName }[] = [
  { path: "/", label: messages.tabs.dashboard, icon: "dashboard" },
  { path: "/kanban", label: messages.tabs.kanban, icon: "kanban" },
  { path: agentsPath, label: messages.tabs.agents, icon: "agents" },
  { path: "/others", label: messages.tabs.others, icon: "others" },
];

function isActive(tabPath: string, location: string): boolean {
  if (tabPath === "/") return location === "/";
  return location === tabPath || location.startsWith(`${tabPath}/`);
}

/** Which lists sit under the tabs on this page (design §5.2). */
function sectionsAt(location: string): { projects: boolean; agents: boolean; others: boolean } {
  const taskPage = /^\/kanban\/[^/]+\/tasks\//.test(location);
  const overview = location === "/" || location === agentsPath;
  return {
    projects: overview || (isActive("/kanban", location) && !taskPage),
    agents: overview,
    others: location === "/others",
  };
}

export function Sidebar({
  onLogout,
  onSearch,
}: {
  onLogout?: () => void | Promise<void>;
  onSearch?: () => void;
}) {
  const [location] = useLocation();
  const [logoutFailed, setLogoutFailed] = useState(false);
  const approvals = useApprovals();
  const proposals = useProposals();
  const access = useAccessRequests();
  const pending =
    approvals.data && proposals.data && access.data
      ? pendingCount(approvals.data, proposals.data, access.data)
      : 0;
  const sections = sectionsAt(location);

  function logout() {
    if (!onLogout) return;
    setLogoutFailed(false);
    Promise.resolve(onLogout()).catch(() => setLogoutFailed(true));
  }

  return (
    <aside className="sidebar surface">
      <div className="brand">
        <span className="brand-tile">
          <Icon name="brand" stroke={2.2} />
        </span>
        <span className="brand-text">
          <strong>{messages.appName}</strong>
          <span>{shell.owner(window.location.hostname)}</span>
        </span>
      </div>
      {onSearch && (
        <button type="button" className="side-link side-search" onClick={onSearch}>
          <Icon name="search" />
          <span className="grow">{messages.search.button}</span>
          <kbd className="side-meta">{messages.search.shortcut}</kbd>
        </button>
      )}
      <nav className="side-list" aria-label={shell.mainNav}>
        {TABS.map((tab) => (
          <Link
            key={tab.path}
            href={tab.path}
            className="side-link"
            aria-current={isActive(tab.path, location) ? "page" : undefined}
          >
            <Icon name={tab.icon} />
            <span className="grow">{tab.label}</span>
            {tab.path === "/" && pending > 0 && (
              <span className="nav-badge">
                {pending}
                <span className="sr-only"> {shell.pending}</span>
              </span>
            )}
          </Link>
        ))}
      </nav>
      {sections.projects && <ProjectsSection />}
      <EpicTree location={location} />
      {sections.agents && <AgentsSection />}
      {sections.others && <OthersSection />}
      <div className="side-foot">
        {logoutFailed && <p role="alert">{messages.logoutFailed}</p>}
        <div className="side-foot-row">
          <SyncStatus />
          {onLogout && (
            <button type="button" className="btn small" onClick={logout}>
              {messages.logout}
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  const heading = useId();
  return (
    <section className="side-list" aria-labelledby={heading}>
      <h2 id={heading} className="side-label">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** What stands in a section with nothing to list: why, in one quiet line. */
function Nothing({ failed, empty }: { failed: boolean; empty: string | false }) {
  if (failed) return <p className="side-note">{messages.preview.failed}</p>;
  return <p className="side-note">{empty === false ? messages.loading : empty}</p>;
}

function ProjectsSection() {
  const projects = useProjects();
  const tasks = useTasks();
  const [location] = useLocation();
  return (
    <Section title={shell.projects}>
      {!projects.data?.length ? (
        <Nothing
          failed={projects.isError && !projects.data}
          empty={projects.data ? messages.kanban.noProjects : false}
        />
      ) : (
        projects.data.map((project) => (
          <Link
            key={project.id}
            href={projectPath(project.id)}
            className="side-link"
            aria-current={isActive(projectPath(project.id), location) ? "page" : undefined}
          >
            <ProjectBadge project={project} />
            <span className="grow truncate" title={project.title}>
              {project.title}
            </span>
            {tasks.data && (
              <span className="side-meta">
                {tasks.data.filter((task) => task.project_id === project.id).length}
              </span>
            )}
          </Link>
        ))
      )}
    </Section>
  );
}

/** The lower section of the Others tab: its one page, and the one that is not built yet. */
function OthersSection() {
  return (
    <Section title={messages.others.section}>
      <Link href="/others" className="side-link" aria-current="page">
        <span className="grow">{messages.others.title}</span>
      </Link>
      <span className="side-link side-disabled" aria-disabled="true">
        <span className="grow">{messages.others.settings}</span>
        <span className="side-meta">{messages.others.later}</span>
      </span>
    </Section>
  );
}

function AgentsSection() {
  const agents = useAgents();
  const tasks = useTasks();
  return (
    <Section title={shell.agents}>
      {!agents.data?.length ? (
        <Nothing
          failed={agents.isError && !agents.data}
          empty={agents.data ? messages.others.noAgents : false}
        />
      ) : (
        agents.data.map((agent) => {
          // Without the tasks nothing is known of the agent, so neither a dot nor a task shows.
          const activity = tasks.data && agentActivity(agent.id, tasks.data);
          const said = activity
            ? shell.agentState(
                agent.id,
                activity.state,
                activity.taskId && shortId(activity.taskId),
              )
            : agent.id;
          return (
            <Link
              key={agent.id}
              href={agentsPath}
              className="side-link"
              aria-label={said}
              title={said}
            >
              <span className="side-agent">
                {initials(agent.id)}
                {activity && (
                  <span className="activity" data-state={activity.state} aria-hidden="true" />
                )}
              </span>
              <span className="grow truncate">{agent.id}</span>
              {activity?.taskId && (
                <span className="side-meta mono">{shortId(activity.taskId)}</span>
              )}
            </Link>
          );
        })
      )}
    </Section>
  );
}
