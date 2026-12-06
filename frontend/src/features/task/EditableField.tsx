import { type ReactNode, useId, useState } from "react";
import { ApiProblem } from "../../api/problem";
import { messages } from "../../messages";
import { Icon } from "../../ui/Icon";

const { task: words } = messages;

/**
 * A value the owner can change where it stands. The draft is its own: a poll that brings new
 * values never touches what is being typed, and a refusal keeps it with the server's words beside.
 */
export function EditableField<T>({
  label,
  initial,
  read,
  edit,
  save,
  block = false,
}: {
  /** What the field is called, for the button and the group. */
  label: string;
  /** The draft when the editor opens. */
  initial: T;
  read: ReactNode;
  edit: (draft: T, change: (next: T) => void, id: string) => ReactNode;
  /**
   * Gets the draft and the value the editor opened with: only a draft that differs from what the
   * owner saw is sent, so an agent's change that arrived meanwhile is not undone.
   * Throws an `ApiProblem` when the server refuses.
   */
  save: (draft: T, opened: T) => Promise<void>;
  /** Editor and buttons on their own lines, for long text. */
  block?: boolean;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(initial);
  const [opened, setOpened] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  function start() {
    setDraft(initial);
    setOpened(initial);
    setProblem(null);
    setOpen(true);
  }
  function stop() {
    setOpen(false);
    setProblem(null);
  }
  async function submit() {
    if (saving) return;
    setSaving(true);
    setProblem(null);
    try {
      await save(draft, opened);
      setOpen(false);
    } catch (failure) {
      if (!(failure instanceof ApiProblem)) throw failure;
      setProblem(failure.message);
    } finally {
      setSaving(false);
    }
  }

  if (!open) {
    return (
      <span className="editable" data-block={block || undefined}>
        {read}
        <button
          type="button"
          className="btn ghost small edit-button"
          aria-label={words.edit(label)}
          title={words.edit(label)}
          onClick={start}
        >
          <Icon name="pencil" size={14} />
        </button>
      </span>
    );
  }
  return (
    <form
      className="editing"
      data-block={block || undefined}
      aria-label={words.edit(label)}
      onSubmit={(event) => {
        event.preventDefault();
        void submit();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.stopPropagation();
          stop();
        }
      }}
    >
      {edit(draft, setDraft, id)}
      <span className="editing-actions">
        <button type="submit" className="btn small primary" aria-disabled={saving || undefined}>
          {saving ? words.saving : words.save}
        </button>
        <button type="button" className="btn small ghost" onClick={stop}>
          {words.cancel}
        </button>
      </span>
      {problem && (
        <span role="alert" className="editing-problem">
          {words.notSaved(problem)}
        </span>
      )}
    </form>
  );
}
