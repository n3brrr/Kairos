import type { ReactNode } from "react";
import { Link, useLocation } from "wouter";
import { messages } from "../../messages";

const TABS = [
  { path: "/", label: messages.tabs.dashboard },
  { path: "/kanban", label: messages.tabs.kanban },
  { path: "/others", label: messages.tabs.others },
] as const;

function isActive(tabPath: string, location: string): boolean {
  if (tabPath === "/") return location === "/";
  return location === tabPath || location.startsWith(`${tabPath}/`);
}

export function Frame({ children, onLogout }: { children: ReactNode; onLogout?: () => void }) {
  const [location] = useLocation();
  return (
    <>
      <header className="frame-header">
        <h1>{messages.appName}</h1>
        <nav className="frame-nav">
          {TABS.map((tab) => (
            <Link
              key={tab.path}
              href={tab.path}
              aria-current={isActive(tab.path, location) ? "page" : undefined}
            >
              {tab.label}
            </Link>
          ))}
        </nav>
        {onLogout && (
          <button type="button" onClick={onLogout}>
            {messages.logout}
          </button>
        )}
      </header>
      <main className="frame-main">{children}</main>
    </>
  );
}
