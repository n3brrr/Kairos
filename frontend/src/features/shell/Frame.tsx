import { type ReactNode, useLayoutEffect, useState } from "react";
import { Palette } from "../search/Palette";
import { Sidebar } from "./Sidebar";
import "./shell.css";

export function Frame({
  children,
  onLogout,
}: {
  children: ReactNode;
  /** A rejection means the server did not end the session: the frame stays and says so. */
  onLogout?: () => void | Promise<void>;
}) {
  const [searching, setSearching] = useState(false);
  // In place as soon as the frame is on screen: a press right then must not be lost.
  useLayoutEffect(() => {
    function onKey(event: KeyboardEvent) {
      // A browser's autofill sends keydowns that name no key.
      if (event.key?.toLowerCase() !== "k" || !(event.ctrlKey || event.metaKey)) return;
      event.preventDefault();
      // Not over a dialog or a card in the air: its Escape and Space would answer both.
      if (document.querySelector('[aria-modal="true"], .card[data-dragging="true"]')) return;
      setSearching(true);
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  return (
    <div className="frame">
      <Sidebar onLogout={onLogout} onSearch={() => setSearching(true)} />
      <main className="frame-main">{children}</main>
      {searching && <Palette onClose={() => setSearching(false)} />}
    </div>
  );
}
