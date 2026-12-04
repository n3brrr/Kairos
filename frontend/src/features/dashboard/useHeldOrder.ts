import { type FocusEvent, useRef, useState } from "react";

/**
 * While the pointer or the focus is in a list, what is on screen keeps its place and what a poll
 * brings goes to the end: a button must not slide under a click.
 */
export function useHeldOrder<T extends { key: string }>(items: readonly T[], held = false) {
  const [pointed, setPointed] = useState(false);
  const [focused, setFocused] = useState(false);
  const order = useRef<string[]>([]);
  const holding = held || pointed || focused;
  const place = new Map(order.current.map((key, at) => [key, at]));
  const last = Number.MAX_SAFE_INTEGER;
  const sorted = holding
    ? [...items].sort((a, b) => (place.get(a.key) ?? last) - (place.get(b.key) ?? last))
    : [...items];
  // The same answer however often it renders.
  order.current = sorted.map((item) => item.key);
  return {
    items: sorted,
    holds: {
      onPointerEnter: () => setPointed(true),
      onPointerLeave: () => setPointed(false),
      onFocus: () => setFocused(true),
      onBlur: (event: FocusEvent) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
      },
    },
  };
}
