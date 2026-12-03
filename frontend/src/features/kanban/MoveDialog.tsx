import { useState } from "react";
import { messages } from "../../messages";
import { Dialog } from "../../ui/Dialog";

const { kanban } = messages;

/** Asks for the reason a move needs; a blank one is not sent. */
export function MoveDialog({
  title,
  onConfirm,
  onClose,
}: {
  title: string;
  onConfirm: (reason: string) => void;
  onClose: () => void;
}) {
  const [text, setText] = useState("");
  const reason = text.trim();
  return (
    <Dialog title={title} onClose={onClose}>
      <form
        className="move-form"
        onSubmit={(event) => {
          event.preventDefault();
          if (reason) onConfirm(reason);
        }}
      >
        <label>
          {kanban.reason}
          <textarea
            className="field"
            rows={3}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
        </label>
        <div className="dialog-actions">
          <button type="button" className="btn ghost" onClick={onClose}>
            {kanban.keep}
          </button>
          <button type="submit" className="btn primary" disabled={!reason}>
            {kanban.confirmMove}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
