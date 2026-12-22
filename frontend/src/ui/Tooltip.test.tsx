import { act, fireEvent, render, screen } from "@testing-library/react";
import { Tooltip } from "./Tooltip";

beforeEach(() => vi.useFakeTimers({ shouldAdvanceTime: true }));
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("shows after 350 ms of hover, not before", () => {
  render(
    <Tooltip text="Whole title">
      <a href="/x">Title</a>
    </Tooltip>,
  );
  fireEvent.pointerEnter(screen.getByText("Title"));
  act(() => vi.advanceTimersByTime(300));
  expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  act(() => vi.advanceTimersByTime(100));
  expect(screen.getByRole("tooltip")).toHaveTextContent("Whole title");
});

it("shows on keyboard focus too, and hides on blur", () => {
  render(
    <Tooltip text="Whole title">
      <button type="button">Title</button>
    </Tooltip>,
  );
  fireEvent.focus(screen.getByRole("button"));
  act(() => vi.advanceTimersByTime(400));
  expect(screen.getByRole("tooltip")).toBeInTheDocument();
  fireEvent.blur(screen.getByRole("button"));
  expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
});

it("goes away on Escape", () => {
  render(
    <Tooltip text="Whole title">
      <button type="button">Title</button>
    </Tooltip>,
  );
  fireEvent.focus(screen.getByRole("button"));
  act(() => vi.advanceTimersByTime(400));
  fireEvent.keyDown(screen.getByRole("button"), { key: "Escape" });
  expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
});

it("sits under the child it describes, not at the corner of the window", () => {
  render(
    <Tooltip text="Whole title">
      <button type="button">Title</button>
    </Tooltip>,
  );
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
    left: 120,
    bottom: 80,
  } as DOMRect);
  fireEvent.focus(screen.getByRole("button"));
  act(() => vi.advanceTimersByTime(400));
  expect(screen.getByRole("tooltip")).toHaveStyle({ left: "120px", top: "86px" });
});

it("opens above a child at the foot of the window, so that it is not cut", () => {
  render(
    <Tooltip text="Whole title">
      <button type="button">Title</button>
    </Tooltip>,
  );
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({
    left: 120,
    top: window.innerHeight - 60,
    bottom: window.innerHeight - 20,
  } as DOMRect);
  fireEvent.focus(screen.getByRole("button"));
  act(() => vi.advanceTimersByTime(400));
  expect(screen.getByRole("tooltip")).toHaveStyle({ left: "120px", bottom: "66px" });
});

describe("only when the text is cut", () => {
  it("shows nothing for text that fits", () => {
    render(
      <Tooltip text="Short" onlyWhenCut>
        <span>Short</span>
      </Tooltip>,
    );
    fireEvent.pointerEnter(screen.getByText("Short"));
    act(() => vi.advanceTimersByTime(500));
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it("shows the whole text when it is cut", () => {
    vi.spyOn(HTMLElement.prototype, "scrollWidth", "get").mockReturnValue(300);
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(100);
    render(
      <Tooltip text="A very long title" onlyWhenCut>
        <span>A very…</span>
      </Tooltip>,
    );
    fireEvent.pointerEnter(screen.getByText("A very…"));
    act(() => vi.advanceTimersByTime(400));
    expect(screen.getByRole("tooltip")).toHaveTextContent("A very long title");
  });
});
