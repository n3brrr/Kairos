import { useEffect, useId, useRef, useState } from "react";
import { STATUS_ORDER } from "../../api/queries";
import type { components } from "../../api/schema";
import { shortId } from "../../lib/format";
import { messages } from "../../messages";
import { Dialog } from "../../ui/Dialog";
import { Icon } from "../../ui/Icon";
import { useToast } from "../../ui/Toast";
import { MoveDialog } from "../kanban/MoveDialog";
import { RefusalBar } from "../kanban/RefusalBar";
import { type MoveOptions, type MoveResult, useMoveTask } from "../kanban/useMoveTask";
import "../kanban/kanban.css";

type Task = components["schemas"]["TaskResponse"];
type Status = components["schemas"]["Status"];

const { task: words } = messages;
const { kanban } = messages;

type Refusal = Extract<MoveResult, { ok: false }> & {
  to: Status;
  options: MoveOptions;
  overriding: boolean;
};

/** "…": move the task to another status, or cancel it, through the same door as the board. */
export function TaskMenu({ task }: { task: Task }) {
  const [open, setOpen] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [refusal, setRefusal] = useState<Refusal | null>(null);
  const menu = useRef<HTMLDivElement>(null);
  const opener = useRef<HTMLButtonElement>(null);
  const panel = useId();
  const { move } = useMoveTask();
  const toast = useToast();

  useEffect(() => {
    if (!open) return;
    function onPress(event: PointerEvent) {
      if (!menu.current?.contains(event.target as Node)) setOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onPress);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPress);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  async function send(to: Status, options: MoveOptions = {}) {
    setRefusal(null);
    setOpen(false);
    const result = await move(task.id, to, options);
    if (!result.ok) setRefusal({ ...result, to, options, overriding: false });
  }

  async function copyId() {
    setOpen(false);
    // The item goes with the menu: the focus must not fall to the page.
    opener.current?.focus();
    try {
      await navigator.clipboard.writeText(task.id);
      toast.show(words.copied, "ok");
    } catch {
      // No clipboard here, or the browser refused it.
      toast.show(words.copyFailed, "error");
    }
  }

  return (
    <>
      <div className="task-menu" ref={menu}>
        <button
          ref={opener}
          type="button"
          className="btn ghost icon-button"
          aria-label={words.more}
          aria-haspopup="menu"
          aria-expanded={open}
          aria-controls={open ? panel : undefined}
          onClick={() => setOpen(!open)}
        >
          <Icon name="dots" />
        </button>
        {open && (
          <div id={panel} role="menu" className="task-menu-panel surface" aria-label={words.more}>
            <button
              type="button"
              role="menuitem"
              className="menu-item"
              onClick={() => void copyId()}
            >
              {words.copyId}
            </button>
            <span className="menu-label">{words.moveTo}</span>
            {STATUS_ORDER.filter((status) => status !== task.status && status !== "cancelled").map(
              (status) => (
                <button
                  key={status}
                  type="button"
                  role="menuitem"
                  className="menu-item"
                  onClick={() => void send(status)}
                >
                  {words.moveToStatus(status)}
                </button>
              ),
            )}
            {task.status !== "cancelled" && (
              <button
                type="button"
                role="menuitem"
                className="menu-item danger"
                onClick={() => {
                  setOpen(false);
                  setCancelling(true);
                }}
              >
                {words.cancelTask}
              </button>
            )}
          </div>
        )}
      </div>
      {cancelling && (
        <CancelDialog
          id={task.id}
          onClose={() => setCancelling(false)}
          onConfirm={(reason) => {
            setCancelling(false);
            void send("cancelled", reason ? { reason } : {});
          }}
        />
      )}
      {refusal && !refusal.needsReason && (
        <RefusalBar
          taskId={task.id}
          status={task.status}
          problem={refusal.problem}
          onOverride={
            refusal.canOverride ? () => setRefusal({ ...refusal, overriding: true }) : undefined
          }
          onDismiss={() => setRefusal(null)}
        />
      )}
      {refusal?.needsReason && (
        <MoveDialog
          title={kanban.reasonTitle(shortId(task.id), refusal.to)}
          onClose={() => setRefusal(null)}
          onConfirm={(reason) => void send(refusal.to, { ...refusal.options, reason })}
        />
      )}
      {refusal?.overriding && (
        <MoveDialog
          title={kanban.overrideTitle(shortId(task.id), refusal.to)}
          onClose={() => setRefusal({ ...refusal, overriding: false })}
          onConfirm={(overrideReason) =>
            void send(refusal.to, { ...refusal.options, overrideReason })
          }
        />
      )}
    </>
  );
}

function CancelDialog({
  id,
  onClose,
  onConfirm,
}: {
  id: string;
  onClose: () => void;
  onConfirm: (reason: string) => void;
}) {
  const [text, setText] = useState("");
  return (
    <Dialog title={words.cancelTitle(shortId(id))} onClose={onClose}>
      <form
        className="form"
        onSubmit={(event) => {
          event.preventDefault();
          onConfirm(text.trim());
        }}
      >
        <label>
          {words.cancelReason}
          <textarea
            className="field"
            rows={3}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
        </label>
        <div className="dialog-actions">
          <button type="button" className="btn ghost" onClick={onClose}>
            {words.cancelKeep}
          </button>
          <button type="submit" className="btn danger">
            {words.cancelConfirm}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
