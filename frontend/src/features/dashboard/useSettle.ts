import { createContext, useContext, useRef, useState } from "react";

/** Longer than a double click. */
export const SETTLE_MS = 500;

/**
 * One for the whole page. While a decision is on its way, and for a moment after it lands or a
 * dialog is confirmed, items move: what sits under the pointer is not what was clicked, so no
 * button that decides at once may act, in any card.
 */
export function useSettleState() {
  // Read at the click: a second one comes before any render. The state only greys the buttons.
  const flying = useRef(0);
  const until = useRef(0);
  const [busy, setBusy] = useState(false);
  const unsettle = () => {
    until.current = Date.now() + SETTLE_MS;
  };
  return {
    /** True while any decision is on its way. */
    busy,
    settled: () => flying.current === 0 && Date.now() >= until.current,
    unsettle,
    async hold<T>(send: () => Promise<T>): Promise<T> {
      flying.current += 1;
      setBusy(true);
      try {
        return await send();
      } finally {
        flying.current -= 1;
        setBusy(flying.current > 0);
        unsettle();
      }
    },
  };
}

type Settle = ReturnType<typeof useSettleState>;

export const SettleContext = createContext<Settle | null>(null);

export function useSettle(): Settle {
  const settle = useContext(SettleContext);
  if (!settle) throw new Error("useSettle needs a SettleContext");
  return settle;
}
