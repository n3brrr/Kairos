import type { ReactNode } from "react";

/** The card of every screen: corner dots, a title in capitals and a note at its right. */
export function Panel({
  id,
  title,
  count,
  note,
  as: Tag = "section",
  className = "",
  children,
}: {
  id?: string;
  title: string;
  count?: ReactNode;
  note?: ReactNode;
  as?: "section" | "aside";
  className?: string;
  children: ReactNode;
}) {
  // Named by its title alone: the count beside it changes.
  return (
    <Tag
      id={id}
      className={`panel surface block ${className}`.trim()}
      aria-label={title}
      // Focusable from a script only: where the focus lands when a list empties.
      tabIndex={-1}
    >
      <div className="block-head">
        <h2>
          {title}
          {count}
        </h2>
        {note && <span className="block-note">{note}</span>}
      </div>
      {children}
    </Tag>
  );
}
