import type { KeyboardCoordinateGetter } from "@dnd-kit/core";
import { columnKeys } from "./keyboard";

// Seven columns of 260 px, 12 px apart.
const rects = new Map(
  ["proposed", "backlog", "ready", "in_progress", "in_review", "done", "cancelled"].map(
    (status, at) => [status, { left: at * 272, top: 100 }],
  ),
);

function press(code: string, over: string | null) {
  const preventDefault = vi.fn();
  const args = {
    currentCoordinates: { x: 0, y: 0 },
    context: {
      over: over === null ? null : { id: over },
      active: { data: { current: { status: "backlog" } } },
      droppableRects: rects,
    },
  } as unknown as Parameters<KeyboardCoordinateGetter>[1];
  const to = columnKeys({ code, preventDefault } as unknown as KeyboardEvent, args);
  return { to, preventDefault };
}

it("jumps a whole column with the left and right arrows", () => {
  expect(press("ArrowRight", "backlog").to).toEqual({ x: 2 * 272 + 8, y: 108 });
  expect(press("ArrowLeft", "backlog").to).toEqual({ x: 8, y: 108 });
});

it("starts from the card's own column before it is over anything", () => {
  expect(press("ArrowRight", null).to).toEqual({ x: 2 * 272 + 8, y: 108 });
});

it("stays put at either end and ignores up and down, without scrolling the page", () => {
  expect(press("ArrowLeft", "proposed").to).toBeUndefined();
  expect(press("ArrowRight", "cancelled").to).toBeUndefined();
  const down = press("ArrowDown", "ready");
  expect(down.to).toBeUndefined();
  expect(down.preventDefault).toHaveBeenCalled();
});
