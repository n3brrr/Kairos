import { Redirect, Route, Switch } from "wouter";
import { useSession } from "./api/session";
import { DashboardPreview } from "./features/dashboard/DashboardPreview";
import { ProjectsPreview } from "./features/kanban/ProjectsPreview";
import { LoginPage } from "./features/login/LoginPage";
import { AgentsPreview } from "./features/others/AgentsPreview";
import { Frame } from "./features/shell/Frame";
import { NotFound } from "./features/shell/NotFound";
import { messages } from "./messages";

export function App() {
  const { status, logout } = useSession();
  if (status === "loading") return <p className="loading">{messages.loading}</p>;
  if (status === "anonymous") return <LoginPage />;
  return (
    <Frame onLogout={logout}>
      <Switch>
        <Route path="/">
          <DashboardPreview />
        </Route>
        <Route path="/login">
          <Redirect to="/" replace />
        </Route>
        <Route path="/kanban">
          <ProjectsPreview />
        </Route>
        <Route path="/kanban/:projectId">
          <h2>{messages.tabs.kanban}</h2>
        </Route>
        <Route path="/others">
          <AgentsPreview />
        </Route>
        <Route>
          <NotFound />
        </Route>
      </Switch>
    </Frame>
  );
}
