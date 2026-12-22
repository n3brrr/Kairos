import type { CSSProperties } from "react";
import { VIEWS, type ViewState } from "../../lib/boardView";
import { messages } from "../../messages";

const { views } = messages.kanban;
type View = ViewState["view"];

/** Board, Table or By agent. The marker is as wide as one button and slides to the pressed one. */
export function ViewTabs({ view, onChange }: { view: View; onChange: (view: View) => void }) {
  const place = { "--at": VIEWS.indexOf(view), "--of": VIEWS.length } as CSSProperties;
  return (
    // biome-ignore lint/a11y/useSemanticElements: a fieldset is for form fields.
    <div className="view-tabs" role="group" aria-label={views.label}>
      <span className="marker" style={place} aria-hidden="true" />
      {VIEWS.map((one) => (
        <button key={one} type="button" aria-pressed={one === view} onClick={() => onChange(one)}>
          {views[one]}
        </button>
      ))}
    </div>
  );
}
