import { type FocusEvent, useRef, useState } from "react";

/**
 * While the pointer is over a list, or the keyboard is in it, what is on screen keeps its place and
 * what a poll brings goes to the end: a button must not slide under a click. A focus the app moved
 * itself, after a decision or a jump, holds nothing.
 */
export function useHeldOrder<T extends { key: string }>(items: readonly T[], held = false) {
  const [pointed, setPointed] = useState(false);
  const [focused, setFocused] = useState(false);
  const order = useRef<string[]>([]);
  // An empty list has no element left to say that the pointer or the focus went away.
  if (items.length === 0 && (pointed || focused)) {
    setPointed(false);
    setFocused(false);
  }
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
      // The focus on an article itself was put there by a script or by a click, not by tabbing to
      // a control.
      onFocus: (event: FocusEvent) => {
        // It also ends the hold of a control that has just left the list with its item.
        setFocused(event.target.tagName !== "ARTICLE");
      },
      onBlur: (event: FocusEvent) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
      },
    },
  };
}
