import { useEffect, useState } from "react";
import { messages } from "../../messages";

/** How long ago the list on screen was read. */
export function Updated({ at }: { at: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, []);
  return (
    <span className="updated">
      {messages.kanban.updated(Math.max(0, Math.floor((now - at) / 1000)))}
    </span>
  );
}
