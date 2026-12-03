import type { ReactNode } from "react";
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
  return (
    <div className="frame">
      <Sidebar onLogout={onLogout} />
      <main className="frame-main">{children}</main>
    </div>
  );
}
