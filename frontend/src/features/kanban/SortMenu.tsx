import { SORT_KEYS, type Sort, type SortKey } from "../../lib/boardView";
import { messages } from "../../messages";

const { sort: words } = messages.kanban;

// The toolbar offers these; the table's headers sort by the rest, shown here once chosen.
const OFFERED: readonly SortKey[] = ["created", "priority", "due", "title"];

export function SortMenu({ sort, onChange }: { sort: Sort; onChange: (sort: Sort) => void }) {
  return (
    <label className="sort-menu">
      <span>{words.label}</span>
      <select
        className="field"
        value={sort.key}
        onChange={(event) => onChange({ key: event.target.value as SortKey, desc: false })}
      >
        {SORT_KEYS.filter((key) => OFFERED.includes(key) || key === sort.key).map((key) => (
          <option key={key} value={key}>
            {words.keys[key]}
          </option>
        ))}
      </select>
    </label>
  );
}
