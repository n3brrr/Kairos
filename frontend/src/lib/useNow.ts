import { useEffect, useState } from "react";

const EVERY = 30_000;

/**
 * The time, read again on its own. A poll that brings the same data redraws nothing, so whatever
 * shows an age or "today" has to ask for the clock.
 */
export function useNow(): Date {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const read = () => setNow(Date.now());
    const tick = setInterval(read, EVERY);
    // A tab that comes back to the front catches up at once.
    document.addEventListener("visibilitychange", read);
    return () => {
      clearInterval(tick);
      document.removeEventListener("visibilitychange", read);
    };
  }, []);
  return new Date(now);
}
