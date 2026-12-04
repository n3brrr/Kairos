import { useRef, useState } from "react";
import { ApiProblem } from "../../api/problem";
import { useRefreshDecided } from "../../api/queries";

export type Failure<T> = { item: T; text: string };

/**
 * The decisions taken in one list: one at a time per item, and a refused one stays with the
 * server's words, even after the refreshed list no longer has it.
 */
export function useActions<T extends { key: string }>() {
  const refresh = useRefreshDecided();
  // Read at the click: a second one comes before any render.
  const sending = useRef(new Set<string>());
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  const [failures, setFailures] = useState<ReadonlyMap<string, Failure<T>>>(new Map());

  const dismiss = (key: string) =>
    setFailures((last) => {
      const next = new Map(last);
      next.delete(key);
      return next;
    });

  async function run(item: T, refusal: (message: string) => string, send: () => Promise<unknown>) {
    if (sending.current.has(item.key)) return;
    sending.current.add(item.key);
    setBusy(new Set(sending.current));
    dismiss(item.key);
    try {
      await send();
    } catch (failure) {
      if (!(failure instanceof ApiProblem)) throw failure;
      const gates = failure.gates.map((gate) => ` ${gate.message}`).join("");
      const text = refusal(`${failure.message}${gates}`);
      setFailures((last) => new Map(last).set(item.key, { item, text }));
    } finally {
      // Free again only when the lists say what happened.
      await refresh();
      sending.current.delete(item.key);
      setBusy(new Set(sending.current));
    }
  }

  /** The list as it is, with the refused items it no longer has put back in front. */
  function withRefused(items: readonly T[]): T[] {
    const present = new Set(items.map((item) => item.key));
    const gone = [...failures.values()].filter(({ item }) => !present.has(item.key));
    return [...gone.map(({ item }) => item), ...items];
  }

  return {
    run,
    dismiss,
    withRefused,
    busy: (key: string) => busy.has(key),
    failure: (key: string) => failures.get(key)?.text,
  };
}
