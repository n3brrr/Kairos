import { blockedTasks, blockerGroups } from "../../api/derive";
import { useTasks } from "../../api/queries";
import { messages } from "../../messages";
import { StatusChip } from "../../ui/chips";
import { Block } from "./Block";
import { NeedsYouLink } from "./reveal";
import { Few, ShortId, TaskLine } from "./TaskLine";

const { dashboard } = messages;
const words = dashboard.blockedCard;
const GROUPS = 3;
const WAITING = 4;

export function BlockedCard() {
  const tasks = useTasks();
  const groups = blockerGroups(tasks.data ?? []);
  return (
    <Block
      id="blocked"
      title={words.title}
      count={<span className="block-count">{blockedTasks(tasks.data ?? []).length}</span>}
      note={words.note}
      queries={[tasks]}
    >
      {() => (
        <>
          {groups.length === 0 && <p className="muted">{words.none}</p>}
          {groups.slice(0, GROUPS).map(({ blocker, task, waiting }) => (
            <div key={blocker} className="blocker">
              <div className="blocker-root">
                {task ? (
                  <TaskLine task={task} />
                ) : (
                  <div className="line">
                    <ShortId value={blocker} />
                    <span className="muted">{words.unknown}</span>
                  </div>
                )}
                <div className="line">
                  {task && <StatusChip status={task.status} />}
                  <span className="sub">{words.holds(waiting.length)}</span>
                  <NeedsYouLink taskId={blocker} />
                </div>
              </div>
              <div className="waiting">
                <Few items={waiting} limit={WAITING}>
                  {(held) => (
                    <li key={held.id}>
                      <TaskLine task={held} />
                    </li>
                  )}
                </Few>
              </div>
            </div>
          ))}
          {groups.length > GROUPS && (
            <p className="more">{dashboard.more(groups.length - GROUPS)}</p>
          )}
        </>
      )}
    </Block>
  );
}
