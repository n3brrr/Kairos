import "./ui.css";

// More marks than this cannot be counted by eye: the words beside the meter say it.
const MOST_MARKS = 24;

/** Dots for criteria met or queue slots used. It keeps the progressbar role of the bar it replaces. */
export function Meter({ done, total, label }: { done: number; total: number; label: string }) {
  const count = Math.max(0, Math.floor(total));
  const lit = Math.min(count, Math.max(0, Math.floor(done)));
  return (
    <span
      className="meter"
      role="progressbar"
      aria-label={label}
      aria-valuenow={lit}
      aria-valuemin={0}
      aria-valuemax={count}
    >
      {Array.from({ length: count > MOST_MARKS ? 0 : count }, (_, at) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: identical marks in a row.
        <i key={at} className={at < lit ? "on" : undefined} />
      ))}
    </span>
  );
}
