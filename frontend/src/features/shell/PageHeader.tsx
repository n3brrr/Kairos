import type { ReactNode } from "react";
import { Link } from "wouter";
import { messages } from "../../messages";
import { Icon, type IconName } from "../../ui/Icon";

export type Crumb = { label: string; href?: string };

/** The top of a page: the way here and its actions, then its icon, title and one line. */
export function PageHeader({
  crumbs,
  actions,
  icon,
  title,
  summary,
}: {
  crumbs: readonly Crumb[];
  actions?: ReactNode;
  icon: IconName;
  title: string;
  summary?: ReactNode;
}) {
  return (
    <>
      <div className="page-bar">
        <nav aria-label={messages.shell.breadcrumb}>
          <ol className="crumbs">
            {crumbs.map((crumb, index) => (
              // biome-ignore lint/suspicious/noArrayIndexKey: a path never reorders.
              <li key={index}>
                {crumb.href ? (
                  <Link href={crumb.href} title={crumb.label}>
                    {crumb.label}
                  </Link>
                ) : (
                  <span
                    title={crumb.label}
                    aria-current={index === crumbs.length - 1 ? "page" : undefined}
                  >
                    {crumb.label}
                  </span>
                )}
              </li>
            ))}
          </ol>
        </nav>
        {actions && <div className="page-actions">{actions}</div>}
      </div>
      <header className="page-title">
        <span className="page-icon glass">
          <Icon name={icon} size={24} />
        </span>
        <h1 title={title}>{title}</h1>
        {summary && <p>{summary}</p>}
      </header>
    </>
  );
}
