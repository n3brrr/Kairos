import { useEffect, useId, useState } from "react";
import { useLocation } from "wouter";
import { useAgents, useProjects, useTasks } from "../../api/queries";
import { shortId } from "../../lib/format";
import { taskPath } from "../../lib/paths";
import { messages } from "../../messages";
import { Dialog } from "../../ui/Dialog";
import { type Result, search } from "./match";
import "./search.css";

const { search: words } = messages;

/** Find a task, a project or an agent by typing, and go there. */
export function Palette({ onClose }: { onClose: () => void }) {
  const tasks = useTasks().data ?? [];
  const projects = useProjects().data ?? [];
  const agents = useAgents().data ?? [];
  const [query, setQuery] = useState("");
  const [at, setAt] = useState(0);
  const [, navigate] = useLocation();
  const list = useId();
  // Before anything is typed: what waits for the owner's decision.
  const waiting: Result[] = tasks
    .filter((task) => task.status === "in_review" || task.status === "proposed")
    .slice(0, 8)
    .map((task) => ({ kind: "task", id: task.id, title: task.title, href: taskPath(task) }));
  const typed = query.trim() !== "";
  const results = typed ? search(query, { tasks, projects, agents }) : waiting;
  // A refresh can shorten the list under the cursor.
  const chosen = Math.min(at, Math.max(0, results.length - 1));
  const optionId = (index: number) => `${list}-${index}`;

  useEffect(() => {
    document.getElementById(`${list}-${chosen}`)?.scrollIntoView?.({ block: "nearest" });
  }, [chosen, list]);

  function go(result: Result | undefined) {
    if (!result) return;
    onClose();
    navigate(result.href);
  }

  return (
    <Dialog title={words.title} onClose={onClose}>
      <input
        className="field"
        role="combobox"
        aria-label={words.field}
        aria-controls={list}
        aria-expanded={results.length > 0}
        aria-activedescendant={results.length > 0 ? optionId(chosen) : undefined}
        placeholder={words.placeholder}
        autoComplete="off"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setAt(0);
        }}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown" || event.key === "ArrowUp") {
            event.preventDefault();
            const step = event.key === "ArrowDown" ? 1 : -1;
            setAt(Math.min(Math.max(chosen + step, 0), Math.max(0, results.length - 1)));
          }
          if (event.key === "Enter") {
            event.preventDefault();
            go(results[chosen]);
          }
        }}
      />
      {!typed && waiting.length > 0 && <p className="search-group">{words.waiting}</p>}
      <div id={list} className="search-results" role="listbox" aria-label={words.results}>
        {results.map((result, index) => (
          // biome-ignore lint/a11y/useKeyWithClickEvents: the field holds the focus and the keys.
          <div
            key={`${result.kind}:${result.id}`}
            id={optionId(index)}
            role="option"
            tabIndex={-1}
            aria-selected={index === chosen}
            onClick={() => go(result)}
            onMouseMove={() => setAt(index)}
          >
            <span className="search-kind">{words.kinds[result.kind]}</span>
            <span className="mono">{result.kind === "agent" ? "" : shortId(result.id)}</span>
            <span className="truncate" title={result.title}>
              <Marked text={result.title} query={query} />
            </span>
          </div>
        ))}
      </div>
      {query.trim() !== "" && results.length === 0 && <p className="muted">{words.nothing}</p>}
    </Dialog>
  );
}

/** The text with the first match of the query in a <mark>. */
function Marked({ text, query }: { text: string; query: string }) {
  const wanted = query.trim();
  const at = wanted ? text.toLowerCase().indexOf(wanted.toLowerCase()) : -1;
  if (at < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, at)}
      <mark>{text.slice(at, at + wanted.length)}</mark>
      {text.slice(at + wanted.length)}
    </>
  );
}
