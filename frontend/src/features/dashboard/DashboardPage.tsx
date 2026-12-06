import { useCallback, useState } from "react";
import { Link } from "wouter";
import { messages } from "../../messages";
import { Icon } from "../../ui/Icon";
import { NewTaskDialog } from "../kanban/NewTaskDialog";
import { PageHeader } from "../shell/PageHeader";
import { ActivityCard } from "./ActivityCard";
import { BlockedCard } from "./BlockedCard";
import { EpicsCard } from "./EpicsCard";
import { useDashboardLists } from "./lists";
import { NeedsYou } from "./NeedsYou";
import { ProposedCard } from "./ProposedCard";
import { RevealContext, type Target } from "./reveal";
import { StaleBanner } from "./StaleBanner";
import { Stats } from "./Stats";
import { StatusBar } from "./StatusBar";
import { UnstartedCard } from "./UnstartedCard";
import { UrgentCard } from "./UrgentCard";
import { SettleContext, useSettleState } from "./useSettle";
import "./dashboard.css";

const { dashboard, kanban } = messages;

export function DashboardPage() {
  const lists = useDashboardLists();
  const [creating, setCreating] = useState(false);
  const [target, setTarget] = useState<Target | null>(null);
  const reveal = useCallback(
    (taskId: string) => setTarget((last) => ({ taskId, n: (last?.n ?? 0) + 1 })),
    [],
  );
  const settle = useSettleState();
  return (
    <RevealContext value={reveal}>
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
      <StaleBanner lists={lists} />
      <Stats />
      <div className="dash-columns">
        <div className="dash-column">
          <SettleContext value={settle}>
            <NeedsYou target={target} />
            <StatusBar />
            <ProposedCard />
          </SettleContext>
        </div>
        <div className="dash-column">
          <UrgentCard />
          <BlockedCard />
          <UnstartedCard />
        </div>
      </div>
      <div className="dash-columns">
        <ActivityCard />
        <EpicsCard />
      </div>
      {creating && (
        <NewTaskDialog onClose={() => setCreating(false)} onCreated={() => setCreating(false)} />
      )}
    </RevealContext>
  );
}
