import { useEffect, useState } from "react";

/**
 * Where the focus goes when what held it has left a list: the item now in that place, or the
 * block itself. It never takes the focus from something the reader has moved on to.
 */
export function useLanding(blockId: string) {
  const [landing, setLanding] = useState<{ at: number } | null>(null);
  useEffect(() => {
    if (!landing) return;
    const active = document.activeElement;
    if (active && active !== document.body && active.isConnected) return;
    const block = document.getElementById(blockId);
    const items = block?.querySelectorAll<HTMLElement>("article") ?? [];
    (items[Math.min(landing.at, items.length - 1)] ?? block)?.focus();
  }, [landing, blockId]);
  return (at: number) => setLanding({ at });
}
