import { useState } from "react";
import { messages } from "../../messages";
import { Dialog } from "../../ui/Dialog";

const words = messages.dashboard.needs.act;

/** Asks for the words a refusal needs; a blank one is not sent. */
export function RejectNote({
  title,
  initial = "",
  confirm = words.reject,
  label = words.why,
  placeholder = words.whyHint,
  onConfirm,
  onCancel,
}: {
  title: string;
  /** What was typed the last time, when that rejection did not happen. */
  initial?: string | undefined;
  confirm?: string;
  label?: string;
  placeholder?: string;
  onConfirm: (note: string) => void;
  onCancel: () => void;
}) {
  const [text, setText] = useState(initial);
  const note = text.trim();
  return (
    <Dialog title={title} onClose={onCancel}>
      <form
        className="form"
        onSubmit={(event) => {
          event.preventDefault();
          if (note) onConfirm(note);
        }}
      >
        <label>
          {label}
          <textarea
            className="field"
            rows={3}
            placeholder={placeholder}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
        </label>
        <div className="dialog-actions">
          <button type="button" className="btn ghost" onClick={onCancel}>
            {words.back}
          </button>
          <button type="submit" className="btn primary" disabled={!note}>
            {confirm}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
