import { useRef } from "react";

/** Longer than a double click. */
export const SETTLE_MS = 500;

/**
 * Right after a confirmation, or after a decided item leaves, whatever now sits under the pointer
 * is not what was clicked: a second click that lands there must decide nothing.
 */
export function useSettle() {
  const until = useRef(0);
  return {
    unsettle: () => {
      until.current = Date.now() + SETTLE_MS;
    },
    settled: () => Date.now() >= until.current,
  };
}
