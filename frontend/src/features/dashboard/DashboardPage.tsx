import { useState } from "react";
import { Link } from "wouter";
import { messages } from "../../messages";
import { Icon } from "../../ui/Icon";
import { NewTaskDialog } from "../kanban/NewTaskDialog";
import { PageHeader } from "../shell/PageHeader";
import { NeedsYouPreview } from "./NeedsYouPreview";
import { StaleBanner } from "./StaleBanner";
import { Stats } from "./Stats";
import { StatusBar } from "./StatusBar";
import "./dashboard.css";

const { dashboard, kanban } = messages;

export function DashboardPage() {
  const [creating, setCreating] = useState(false);
  return (
    <>
      <PageHeader
        crumbs={[{ label: messages.appName }, { label: messages.tabs.dashboard }]}
        title={messages.tabs.dashboard}
        actions={
          <>
            <Link href="/kanban" className="btn">
              {dashboard.openBoard}
            </Link>
            <button type="button" className="btn primary" onClick={() => setCreating(true)}>
              <Icon name="plus" />
              {kanban.newTask}
            </button>
          </>
        }
      />
      <StaleBanner />
      <Stats />
      <div className="dash-columns">
        <div className="dash-column">
          <NeedsYouPreview />
          <StatusBar />
        </div>
        <div className="dash-column" />
      </div>
      {creating && (
        <NewTaskDialog onClose={() => setCreating(false)} onCreated={() => setCreating(false)} />
      )}
    </>
  );
}
