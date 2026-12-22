import { QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { makeQueryClient } from "../../api/queryClient";
import { messages } from "../../messages";
import { boardRoutes, TASKS, task } from "../../test/board";
import { mockFetch, type Reply } from "../../test/mockFetch";
import { renderApp, SESSION } from "../../test/renderApp";
import { NewTaskDialog } from "./NewTaskDialog";

const { kanban, statuses } = messages;
const CREATE = "POST /api/tasks";
const made = task({ id: "n1", title: "Write the release notes", status: "backlog" });

async function openDialog(routes: Parameters<typeof mockFetch>[0] = {}) {
  let created = false;
  const fetchMock = mockFetch({
    "GET /api/session": { json: SESSION },
    ...boardRoutes(),
    "GET /api/tasks": () => ({ json: created ? [...TASKS, made] : TASKS }),
    [CREATE]: () => {
      created = true;
      return { json: made };
    },
    ...routes,
  });
  renderApp("/kanban/kairos");
  fireEvent.click(await screen.findByRole("button", { name: kanban.newTask }));
  const dialog = within(screen.getByRole("dialog", { name: kanban.newTask }));
  return { fetchMock, dialog };
}

type Dialog = Awaited<ReturnType<typeof openDialog>>["dialog"];

const write = (dialog: Dialog, label: string, value: string) =>
  fireEvent.change(dialog.getByLabelText(label), { target: { value } });
const submit = (dialog: Dialog) => dialog.getByRole("button", { name: kanban.create });
const posted = (calls: Request[]) =>
  Promise.all(calls.filter((call) => call.method === "POST").map((call) => call.json()));

it("creates a task in the project, closes, and shows its card in Backlog", async () => {
  const { fetchMock, dialog } = await openDialog();
  expect(dialog.queryByLabelText(kanban.projectField)).not.toBeInTheDocument();
  write(dialog, kanban.taskTitle, "  Write the release notes  ");
  write(dialog, kanban.type, "chore");
  write(dialog, kanban.priority, "P1");
  write(dialog, kanban.description, "For 0.2");
  await act(async () => fireEvent.click(submit(dialog)));
  await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
  expect(await posted(fetchMock.calls)).toEqual([
    {
      title: "Write the release notes",
      type: "chore",
      project_id: "kairos",
      priority: "P1",
      description: "For 0.2",
    },
  ]);
  const backlog = within(screen.getByRole("region", { name: statuses.backlog }));
  expect(await backlog.findByText("Write the release notes")).toBeInTheDocument();
});

it("starts as a P2 feature and offers the five types", async () => {
  const { dialog } = await openDialog();
  expect(dialog.getByLabelText(kanban.priority)).toHaveValue("P2");
  expect(dialog.getByLabelText(kanban.type)).toHaveValue("feature");
  const offered = within(dialog.getByLabelText(kanban.type))
    .getAllByRole("option")
    .map((option) => (option as HTMLOptionElement).value);
  expect(offered).toEqual(["bug", "feature", "chore", "research", "personal"]);
});

it("does not send a blank title", async () => {
  const { fetchMock, dialog } = await openDialog();
  expect(submit(dialog)).toBeDisabled();
  write(dialog, kanban.taskTitle, "   ");
  expect(submit(dialog)).toBeDisabled();
  fireEvent.submit(dialog.getByLabelText(kanban.taskTitle).closest("form") as HTMLFormElement);
  expect(await posted(fetchMock.calls)).toEqual([]);
});

it.each<[string, Reply, string]>([
  [
    "a refusal",
    { status: 403, json: { code: "not_permitted", message: "Not allowed here.", gates: [] } },
    "Not allowed here.",
  ],
  [
    "an invalid field",
    {
      status: 422,
      json: {
        code: "invalid_request",
        message: "The request is not valid.",
        errors: [{ loc: ["body", "title"], msg: "too long" }],
      },
    },
    kanban.refused("The request is not valid.", ["title"]),
  ],
])("shows %s in the dialog and keeps what was written", async (_, reply, said) => {
  const { dialog } = await openDialog({ [CREATE]: reply });
  write(dialog, kanban.taskTitle, "Write the release notes");
  await act(async () => fireEvent.click(submit(dialog)));
  expect(await dialog.findByRole("alert")).toHaveTextContent(said);
  expect(dialog.getByLabelText(kanban.taskTitle)).toHaveValue("Write the release notes");
  expect(submit(dialog)).toBeEnabled();
});

it("marks the first field the server refused and gives it the focus", async () => {
  const { dialog } = await openDialog({
    [CREATE]: {
      status: 422,
      json: {
        code: "invalid_request",
        message: "Not valid.",
        errors: [{ loc: ["body", "description"] }, { loc: ["body", "title"] }],
      },
    },
  });
  write(dialog, kanban.taskTitle, "x");
  await act(async () => fireEvent.click(submit(dialog)));
  await dialog.findByRole("alert");
  expect(dialog.getByLabelText(kanban.taskTitle)).toBeInvalid();
  expect(dialog.getByLabelText(kanban.taskTitle)).toHaveFocus();
  expect(dialog.getByLabelText(kanban.type)).toBeValid();
});

it("sends once while the answer is on its way", async () => {
  let release: (reply: Reply) => void = () => {};
  const reply = new Promise<Reply>((resolve) => {
    release = resolve;
  });
  const { fetchMock, dialog } = await openDialog({ [CREATE]: reply });
  write(dialog, kanban.taskTitle, "Write the release notes");
  await act(async () => fireEvent.click(submit(dialog)));
  await waitFor(() => expect(submit(dialog)).toBeDisabled());
  fireEvent.submit(dialog.getByLabelText(kanban.taskTitle).closest("form") as HTMLFormElement);
  expect(await posted(fetchMock.calls)).toHaveLength(1);
  await act(async () => release({ json: made }));
});

it("offers New under Backlog only, and it opens the same form", async () => {
  mockFetch({ "GET /api/session": { json: SESSION }, ...boardRoutes() });
  renderApp("/kanban/kairos");
  const backlog = within(await screen.findByRole("region", { name: statuses.backlog }));
  expect(screen.getAllByRole("button", { name: kanban.newCard })).toHaveLength(1);
  fireEvent.click(backlog.getByRole("button", { name: kanban.newCard }));
  expect(screen.getByRole("dialog", { name: kanban.newTask })).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: kanban.close }));
  expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
});

it("asks for the project when none is given", async () => {
  const fetchMock = mockFetch({
    "GET /api/projects": boardRoutes()["GET /api/projects"] as Reply,
    [CREATE]: { json: made },
  });
  const onCreated = vi.fn();
  render(
    <QueryClientProvider client={makeQueryClient()}>
      <NewTaskDialog onClose={() => {}} onCreated={onCreated} />
    </QueryClientProvider>,
  );
  const dialog = within(screen.getByRole("dialog"));
  await dialog.findByRole("option", { name: "Lab" });
  write(dialog, kanban.taskTitle, "Write the release notes");
  write(dialog, kanban.projectField, "lab");
  await act(async () => fireEvent.click(submit(dialog)));
  expect((await posted(fetchMock.calls))[0]).toMatchObject({ project_id: "lab" });
  await waitFor(() => expect(onCreated).toHaveBeenCalledWith(made));
});
