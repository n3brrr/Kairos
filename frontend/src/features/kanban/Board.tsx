import {
  type Announcements,
  type CollisionDetection,
  DndContext,
  type DragEndEvent,
  DragOverlay,
  type DragStartEvent,
  KeyboardSensor,
  PointerSensor,
  pointerWithin,
  rectIntersection,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import { useEffect, useRef, useState } from "react";
import { STATUS_ORDER, usePolling, useTasks } from "../../api/queries";
import type { components } from "../../api/schema";
import { shortId } from "../../lib/format";
import { messages } from "../../messages";
import { useToast } from "../../ui/Toast";
import { CancelledColumn } from "./CancelledColumn";
import { BoardFactsContext, CardFace, type CardFx, useBoardFacts } from "./Card";
import { Column, SHOWN_DONE } from "./Column";
import { columnKeys } from "./keyboard";
import { MoveDialog } from "./MoveDialog";
import { RefusalBar } from "./RefusalBar";
import { type MoveOptions, type MoveResult, useMoveTask } from "./useMoveTask";
import "./kanban.css";

type Task = components["schemas"]["TaskResponse"];
type Status = components["schemas"]["Status"];

const { kanban } = messages;

// The longest of the two animations in ui.css (`.flash`).
const FX_MS = 900;

/** A move the server refused, and what was asked, to ask again with a reason. */
type Refusal = Extract<MoveResult, { ok: false }> & {
  taskId: string;
  to: Status;
  options: MoveOptions;
  overriding: boolean;
};

// Under the pointer when there is one; by overlap for the keyboard, which has none.
const collide: CollisionDetection = (args) =>
  args.pointerCoordinates ? pointerWithin(args) : rectIntersection(args);

const named = (id: string | number) => shortId(String(id));

const announcements: Announcements = {
  onDragStart: ({ active }) => kanban.drag.pickedUp(named(active.id)),
  onDragOver: ({ active, over }) =>
    over ? kanban.drag.over(named(active.id), over.id as Status) : undefined,
  onDragEnd: ({ active, over }) =>
    over
      ? kanban.drag.dropped(named(active.id), over.id as Status)
      : kanban.drag.outside(named(active.id)),
  onDragCancel: ({ active }) => kanban.drag.cancelled(named(active.id)),
};

/** The seven columns of a project, and what a drag between them asks of the server. */
export function Board({ tasks, onNew }: { tasks: Task[]; onNew: () => void }) {
  const all = useTasks().data ?? tasks;
  const facts = useBoardFacts(all);
  const { move } = useMoveTask();
  const { pause, resume } = usePolling();
  // The card in the air, and the status it had when it was picked up.
  const lifted = useRef<{ id: string; seen: Status } | null>(null);
  const [liftedId, setLiftedId] = useState<string | null>(null);
  const [lastMoved, setLastMoved] = useState<string | null>(null);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  // What the server's last answer does to its card, for as long as that animation lasts.
  const [fx, setFx] = useState<CardFx | null>(null);
  useEffect(() => {
    if (!fx) return;
    const over = setTimeout(() => setFx(null), FX_MS);
    return () => clearTimeout(over);
  }, [fx]);
  const toast = useToast();

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: columnKeys }),
  );

  // Leaving the board with a card in the air must not leave the polling held.
  useEffect(
    () => () => {
      if (lifted.current) resume();
      lifted.current = null;
    },
    [resume],
  );

  function putDown() {
    const was = lifted.current;
    if (!was) return null;
    lifted.current = null;
    setLiftedId(null);
    resume();
    return was;
  }

  function pickUp({ active }: DragStartEvent) {
    putDown();
    const task = all.find((candidate) => candidate.id === active.id);
    if (!task) return;
    lifted.current = { id: task.id, seen: task.status };
    setLiftedId(task.id);
    pause();
  }

  async function send(taskId: string, to: Status, options: MoveOptions) {
    setRefusal(null);
    setFx(null);
    setLastMoved(taskId);
    const result = await move(taskId, to, options);
    if (result.ok) {
      setFx({ id: taskId, kind: "flash" });
      toast.show(kanban.moved(shortId(taskId), to), "ok");
      return;
    }
    setRefusal({ ...result, taskId, to, options, overriding: false });
    // A move that only lacks its reason was not refused: the question follows.
    if (!result.needsReason) setFx({ id: taskId, kind: "shake" });
  }

  function letGo({ over }: DragEndEvent) {
    const was = putDown();
    const to = over?.id as Status | undefined;
    if (!was || !to || to === was.seen) return;
    // The server is told what the owner saw, so a card an agent moved meanwhile is refused.
    void send(was.id, to, { expected: was.seen });
  }

  const inColumn = (status: Status) => tasks.filter((task) => task.status === status);
  // `all` keeps the server's order, which is creation's: the tasks given may be sorted.
  const given = new Set(tasks.map((task) => task.id));
  const newestDone = new Set(
    all
      .filter((task) => task.status === "done" && given.has(task.id))
      .slice(-SHOWN_DONE)
      .map((task) => task.id),
  );
  const inTheAir = all.find((task) => task.id === liftedId);
  const refused = refusal && all.find((task) => task.id === refusal.taskId);

  return (
    <BoardFactsContext.Provider value={facts}>
      <DndContext
        id="board"
        sensors={sensors}
        collisionDetection={collide}
        accessibility={{
          announcements,
          screenReaderInstructions: { draggable: kanban.drag.instructions },
        }}
        onDragStart={pickUp}
        onDragEnd={letGo}
        onDragCancel={putDown}
      >
        <section className="board" aria-label={kanban.board}>
          {STATUS_ORDER.map((status) =>
            status === "cancelled" ? (
              <CancelledColumn key={status} tasks={inColumn(status)} fx={fx} />
            ) : (
              <Column
                key={status}
                status={status}
                tasks={inColumn(status)}
                newest={newestDone}
                keep={lastMoved}
                fx={fx}
                // The owner writes tasks into Backlog; no other column starts one.
                onNew={status === "backlog" ? onNew : undefined}
              />
            ),
          )}
        </section>
        <DragOverlay dropAnimation={null}>
          {inTheAir && (
            <div className="card picked" data-status={inTheAir.status}>
              <CardFace task={inTheAir} />
            </div>
          )}
        </DragOverlay>
      </DndContext>
      {refusal && !refusal.needsReason && refused && (
        <RefusalBar
          taskId={refusal.taskId}
          status={refused.status}
          problem={refusal.problem}
          onOverride={
            refusal.canOverride ? () => setRefusal({ ...refusal, overriding: true }) : undefined
          }
          onDismiss={() => setRefusal(null)}
        />
      )}
      {refusal?.needsReason && (
        <MoveDialog
          title={kanban.reasonTitle(shortId(refusal.taskId), refusal.to)}
          onClose={() => setRefusal(null)}
          onConfirm={(reason) =>
            void send(refusal.taskId, refusal.to, { ...refusal.options, reason })
          }
        />
      )}
      {refusal?.overriding && (
        <MoveDialog
          title={kanban.overrideTitle(shortId(refusal.taskId), refusal.to)}
          onClose={() => setRefusal({ ...refusal, overriding: false })}
          onConfirm={(overrideReason) =>
            void send(refusal.taskId, refusal.to, { ...refusal.options, overrideReason })
          }
        />
      )}
    </BoardFactsContext.Provider>
  );
}
