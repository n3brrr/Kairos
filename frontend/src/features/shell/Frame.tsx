import { type ReactNode, useEffect, useState } from "react";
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
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key.toLowerCase() !== "k" || !(event.ctrlKey || event.metaKey)) return;
      event.preventDefault();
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
