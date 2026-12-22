import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { api } from "../../api/client";
import { ApiProblem, unwrap } from "../../api/problem";
import { useProjects } from "../../api/queries";
import type { components } from "../../api/schema";
import { messages } from "../../messages";
import { Dialog } from "../../ui/Dialog";
import "./kanban.css";

type Schemas = components["schemas"];
type Task = Schemas["TaskResponse"];
type NewTask = Pick<
  Schemas["CreateTaskRequest"],
  "title" | "type" | "project_id" | "priority" | "description"
>;

const { kanban } = messages;

// The types migration `0001` seeds; no route lists them.
const TYPES = ["bug", "feature", "chore", "research", "personal"] as const;
const PRIORITIES: readonly Schemas["Priority"][] = ["P0", "P1", "P2", "P3"];

/** The owner writes a task down; the server names it and puts it in Backlog. */
export function NewTaskDialog({
  projectId,
  onClose,
  onCreated,
}: {
  /** Absent where no project is open: the form then asks for one. */
  projectId?: string;
  onClose: () => void;
  onCreated: (task: Task) => void;
}) {
  const client = useQueryClient();
  const projects = useProjects().data;
  const [chosen, setChosen] = useState("");
  const [title, setTitle] = useState("");
  const [type, setType] = useState<string>("feature");
  const [priority, setPriority] = useState<Schemas["Priority"]>("P2");
  const [description, setDescription] = useState("");
  const project = projectId ?? (chosen || projects?.[0]?.id);

  const create = useMutation({
    // The generated type asks for every field; the ones left out take the server's defaults.
    mutationFn: (body: NewTask) =>
      unwrap(api.POST("/api/tasks", { body: body as Schemas["CreateTaskRequest"] })),
    onSuccess: async (task) => {
      // A list asked for before the task existed must not drop it again.
      await client.cancelQueries({ queryKey: ["tasks"] });
      client.setQueryData<Task[]>(["tasks"], (tasks) => tasks && [...tasks, task]);
      void client.invalidateQueries({ queryKey: ["tasks"] });
      onCreated(task);
    },
  });
  const ready = title.trim() !== "" && project !== undefined && !create.isPending;

  function send() {
    if (!ready || project === undefined) return;
    create.mutate({
      title: title.trim(),
      type,
      project_id: project,
      priority,
      description: description.trim(),
    });
  }

  const problem = create.error instanceof ApiProblem ? create.error : null;
  const refused = (field: keyof NewTask) => problem?.fields.includes(field) || undefined;
  const form = useRef<HTMLFormElement>(null);
  // The button that sent it was disabled meanwhile: the focus goes to what must be corrected.
  useEffect(() => {
    if (problem) form.current?.querySelector<HTMLElement>("[aria-invalid]")?.focus();
  }, [problem]);

  return (
    <Dialog title={kanban.newTask} onClose={onClose}>
      <form
        ref={form}
        className="form"
        onSubmit={(event) => {
          event.preventDefault();
          send();
        }}
      >
        <label>
          {kanban.taskTitle}
          <input
            className="field"
            aria-invalid={refused("title")}
            value={title}
            onChange={(event) => setTitle(event.target.value)}
          />
        </label>
        {projectId === undefined && (
          <label>
            {kanban.projectField}
            <select
              className="field"
              aria-invalid={refused("project_id")}
              value={project ?? ""}
              onChange={(event) => setChosen(event.target.value)}
            >
              {projects?.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.title}
                </option>
              ))}
            </select>
          </label>
        )}
        <div className="form-row">
          <label>
            {kanban.type}
            <select
              className="field"
              aria-invalid={refused("type")}
              value={type}
              onChange={(event) => setType(event.target.value)}
            >
              {TYPES.map((value) => (
                <option key={value} value={value}>
                  {kanban.types[value]}
                </option>
              ))}
            </select>
          </label>
          <label>
            {kanban.priority}
            <select
              className="field"
              aria-invalid={refused("priority")}
              value={priority}
              onChange={(event) => setPriority(event.target.value as Schemas["Priority"])}
            >
              {PRIORITIES.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
          </label>
        </div>
        <label>
          {kanban.description}
          <textarea
            className="field"
            rows={4}
            aria-invalid={refused("description")}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
          />
        </label>
        {problem && (
          <p role="alert" className="error">
            {kanban.refused(problem.message, problem.fields)}
          </p>
        )}
        <div className="dialog-actions">
          <button type="button" className="btn ghost" onClick={onClose}>
            {kanban.close}
          </button>
          <button
            type="submit"
            className={create.isPending ? "btn primary busy" : "btn primary"}
            disabled={!ready}
          >
            {kanban.create}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
