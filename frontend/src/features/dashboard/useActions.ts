import { useRef, useState } from "react";
import { ApiProblem } from "../../api/problem";
import { useRefreshDecided } from "../../api/queries";

export type Failure<T> = { item: T; text: string; at: number };

/**
 * The decisions taken in one list: one at a time per item, and a refused one stays where it was
 * with the server's words, even after the refreshed list no longer has it.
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

  /** Why something never reached the server, said where a server refusal would be. */
  const refuse = (item: T, at: number, text: string) =>
    setFailures((last) => new Map(last).set(item.key, { item, text, at }));

  /** True when the server took it. `at` is where the item stands in its list. */
  async function run(
    item: T,
    at: number,
    refusal: (message: string) => string,
    send: () => Promise<unknown>,
  ): Promise<boolean> {
    if (sending.current.has(item.key)) return false;
    sending.current.add(item.key);
    setBusy(new Set(sending.current));
    dismiss(item.key);
    try {
      await send();
      return true;
    } catch (failure) {
      if (!(failure instanceof ApiProblem)) throw failure;
      const gates = failure.gates.map((gate) => ` ${gate.message}`).join("");
      const text = refusal(`${failure.message}${gates}`);
      refuse(item, at, text);
      return false;
    } finally {
      // Free again only when the lists say what happened.
      await refresh();
      sending.current.delete(item.key);
      setBusy(new Set(sending.current));
    }
  }

  /** The list as it is, with each refused item it no longer has back in its place. */
  function withRefused(items: readonly T[]): T[] {
    const present = new Set(items.map((item) => item.key));
    const all = [...items];
    const gone = [...failures.values()].filter(({ item }) => !present.has(item.key));
    for (const { item, at } of gone.sort((a, b) => a.at - b.at)) all.splice(at, 0, item);
    return all;
  }

  return {
    run,
    refuse,
    dismiss,
    withRefused,
    busy: (key: string) => busy.has(key),
    failure: (key: string) => failures.get(key)?.text,
  };
}
