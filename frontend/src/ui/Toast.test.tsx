import { act, render, screen } from "@testing-library/react";
import { ToastProvider, useToast } from "./Toast";

function Pusher({ tone = "ok", text = "Saved" }: { tone?: "ok" | "error"; text?: string }) {
  const { show } = useToast();
  return (
    <button type="button" onClick={() => show(text, tone)}>
      push {text}
    </button>
  );
}

beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
afterEach(() => vi.useRealTimers());

const click = (name: string) =>
  act(() => {
    screen.getByRole("button", { name }).click();
  });

it("announces a toast in a status region and removes it after 3.2 s", () => {
  render(
    <ToastProvider>
      <Pusher />
    </ToastProvider>,
  );
  click("push Saved");
  expect(screen.getByRole("status")).toHaveTextContent("Saved");
  act(() => vi.advanceTimersByTime(3100));
  expect(screen.getByRole("status")).toHaveTextContent("Saved");
  act(() => vi.advanceTimersByTime(600));
  expect(screen.queryByText("Saved")).not.toBeInTheDocument();
});

it("stacks two toasts", () => {
  render(
    <ToastProvider>
      <Pusher text="One" />
      <Pusher text="Two" tone="error" />
    </ToastProvider>,
  );
  click("push One");
  click("push Two");
  expect(screen.getByText("One")).toBeInTheDocument();
  expect(screen.getByText("Two")).toBeInTheDocument();
});

it("still disappears with reduced motion", () => {
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: true, media: query }));
  render(
    <ToastProvider>
      <Pusher />
    </ToastProvider>,
  );
  click("push Saved");
  act(() => vi.advanceTimersByTime(4000));
  expect(screen.queryByText("Saved")).not.toBeInTheDocument();
  vi.unstubAllGlobals();
});

it("is a no-op without a provider, so a lone component still renders", () => {
  render(<Pusher />);
  click("push Saved");
  expect(screen.queryByText("Saved")).not.toBeInTheDocument();
});

it("has its status region before anything is said, so a screen reader hears the first one", () => {
  render(
    <ToastProvider>
      <Pusher />
    </ToastProvider>,
  );
  expect(screen.getByRole("status")).toBeEmptyDOMElement();
});
