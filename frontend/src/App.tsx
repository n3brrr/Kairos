import { Redirect, Route, Switch } from "wouter";
import { useSession } from "./api/session";
import { AgentsPage } from "./features/agents/AgentsPage";
import { DashboardPage } from "./features/dashboard/DashboardPage";
import { KanbanPage } from "./features/kanban/KanbanPage";
import { ProjectList } from "./features/kanban/ProjectList";
import { LoginPage } from "./features/login/LoginPage";
import { OthersPage } from "./features/others/OthersPage";
import { Frame } from "./features/shell/Frame";
import { NotFound } from "./features/shell/NotFound";
import { TaskPage } from "./features/task/TaskPage";
import { agentsPath } from "./lib/paths";
import { messages } from "./messages";
import { ToastProvider } from "./ui/Toast";

export function App() {
  const { status, logout } = useSession();
  if (status === "loading") return <p className="loading">{messages.loading}</p>;
  if (status === "anonymous") return <LoginPage />;
  return (
    <ToastProvider>
      <Frame onLogout={logout}>
        <Switch>
          <Route path="/">
            <DashboardPage />
          </Route>
          <Route path="/login">
            <Redirect to="/" replace />
          </Route>
          <Route path="/kanban">
            <ProjectList />
          </Route>
          <Route path="/kanban/:projectId/tasks/:taskId">
            {(params) => (
              <TaskPage projectId={params.projectId ?? ""} taskId={params.taskId ?? ""} />
            )}
          </Route>
          <Route path="/kanban/:projectId">
            {(params) => <KanbanPage projectId={params.projectId ?? ""} />}
          </Route>
          <Route path={agentsPath}>
            <AgentsPage />
          </Route>
          <Route path="/others">
            <OthersPage />
          </Route>
          <Route>
            <NotFound />
          </Route>
        </Switch>
      </Frame>
    </ToastProvider>
  );
}
