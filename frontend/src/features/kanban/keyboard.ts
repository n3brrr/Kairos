import type { KeyboardCoordinateGetter } from "@dnd-kit/core";
import { STATUS_ORDER } from "../../api/queries";
import type { components } from "../../api/schema";

type Status = components["schemas"]["Status"];

const INSET = 8;

/** While a card is held by keyboard, left and right take it to the next column, one press each. */
export const columnKeys: KeyboardCoordinateGetter = (event, { context }) => {
  // The arrows belong to the drag: the page must not scroll under it.
  if (event.code.startsWith("Arrow")) event.preventDefault();
  const step = event.code === "ArrowRight" ? 1 : event.code === "ArrowLeft" ? -1 : 0;
  if (step === 0) return;
  const current = context.over?.id ?? context.active?.data.current?.status;
  const at = STATUS_ORDER.indexOf(current as Status);
  const rect = context.droppableRects.get(STATUS_ORDER[at + step] ?? "");
  return rect && { x: rect.left + INSET, y: rect.top + INSET };
};
