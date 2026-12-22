import { useEffect, useId, useRef, useState } from "react";
import { STATUS_ORDER } from "../../api/queries";
import type { components } from "../../api/schema";
import { activeFields, type Filter, NO_FILTER } from "../../lib/boardView";
import { shortId } from "../../lib/format";
import { messages } from "../../messages";

type Schemas = components["schemas"];

const { kanban } = messages;
const { filter: words } = kanban;

type ListField = Exclude<keyof Filter, "blocked">;
type Option = { value: string; label: string };

/** The choices are what the project's tasks hold, plus whatever the address already names. */
function options(
  field: ListField,
  filter: Filter,
  tasks: readonly Schemas["TaskResponse"][],
  epics: readonly Schemas["EpicResponse"][],
): Option[] {
  const found = (values: readonly string[], label: (value: string) => string) =>
    [...new Set([...values, ...filter[field]])].map((value) => ({ value, label: label(value) }));
  switch (field) {
    case "status":
      return STATUS_ORDER.map((value) => ({ value, label: messages.statuses[value] }));
    case "priority":
      return ["P0", "P1", "P2", "P3"].map((value) => ({ value, label: value }));
    case "assignee":
      return found(
        tasks.map((task) => task.assignee ?? ""),
        (value) => value || kanban.unassigned,
      );
    case "type":
      return found(
        tasks.map((task) => task.type),
        (value) =>
          // A value from the address may be any word, `__proto__` included.
          Object.hasOwn(kanban.types, value)
            ? kanban.types[value as keyof typeof kanban.types]
            : value,
      );
    case "label":
      return found(
        tasks.flatMap((task) => task.labels),
        (value) => value,
      );
    case "epic":
      return found(
        epics.map((epic) => epic.id),
        (value) => epics.find((epic) => epic.id === value)?.title ?? shortId(value),
      );
  }
}

const FIELDS: readonly ListField[] = ["status", "priority", "assignee", "type", "label", "epic"];

export function FilterMenu({
  filter,
  tasks,
  epics,
  onChange,
}: {
  filter: Filter;
  tasks: readonly Schemas["TaskResponse"][];
  epics: readonly Schemas["EpicResponse"][];
  onChange: (filter: Filter) => void;
}) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useId();
  const count = activeFields(filter);
  const menu = useRef<HTMLDivElement>(null);

  // A press on empty ground moves no focus, so the blur below does not see it.
  useEffect(() => {
    if (!open) return;
    function onPress(event: PointerEvent) {
      if (!menu.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", onPress);
    return () => document.removeEventListener("pointerdown", onPress);
  }, [open]);

  function toggle(field: ListField, value: string) {
    const chosen: readonly string[] = filter[field];
    const next = chosen.includes(value) ? chosen.filter((v) => v !== value) : [...chosen, value];
    onChange({ ...filter, [field]: next } as Filter);
  }

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: Escape from anywhere inside closes it.
    <div
      ref={menu}
      className="filter-menu"
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        setOpen(false);
        button.current?.focus();
      }}
      onBlur={(event) => {
        if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) {
          setOpen(false);
        }
      }}
    >
      <button
        ref={button}
        type="button"
        className="btn sm"
        aria-expanded={open}
        aria-controls={panel}
        data-active={count > 0}
        onClick={() => setOpen(!open)}
      >
        {words.button(count)}
      </button>
      {open && (
        <div id={panel} className="menu-panel surface">
          {FIELDS.map((field) => {
            const choices = options(field, filter, tasks, epics);
            return (
              choices.length > 0 && (
                <fieldset key={field}>
                  <legend>{words[field]}</legend>
                  {choices.map(({ value, label }) => (
                    <label key={value} className="toggle">
                      <input
                        type="checkbox"
                        checked={(filter[field] as readonly string[]).includes(value)}
                        onChange={() => toggle(field, value)}
                      />
                      <span>{label}</span>
                    </label>
                  ))}
                </fieldset>
              )
            );
          })}
          <label className="toggle">
            <input
              type="checkbox"
              checked={filter.blocked}
              onChange={() => onChange({ ...filter, blocked: !filter.blocked })}
            />
            <span>{words.blocked}</span>
          </label>
          {count > 0 && (
            <button
              type="button"
              className="btn ghost sm"
              onClick={() => {
                // This button leaves with the filter: the focus must not leave the menu with it.
                button.current?.focus();
                onChange(NO_FILTER);
              }}
            >
              {words.clear}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
