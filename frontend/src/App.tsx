import { Route, Switch } from "wouter";
import { Frame } from "./features/shell/Frame";
import { NotFound } from "./features/shell/NotFound";
import { messages } from "./messages";

export function App() {
  return (
    <Frame>
      <Switch>
        <Route path="/">
          <h2>{messages.tabs.dashboard}</h2>
        </Route>
        <Route path="/kanban/:projectId?">
          <h2>{messages.tabs.kanban}</h2>
        </Route>
        <Route path="/others">
          <h2>{messages.tabs.others}</h2>
        </Route>
        <Route>
          <NotFound />
        </Route>
      </Switch>
    </Frame>
  );
}
