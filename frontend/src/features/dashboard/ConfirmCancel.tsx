import { useState } from "react";
import type { components } from "../../api/schema";
import { shortId } from "../../lib/format";
import { messages } from "../../messages";
import { Dialog } from "../../ui/Dialog";
import { SETTLE_MS } from "./useSettle";

const words = messages.dashboard.needs.act;
const together = new Intl.ListFormat("en-GB", { type: "conjunction" });

/** A cancellation cannot be taken back, so it is asked twice. */
export function ConfirmCancel({
  id,
  title,
  holds,
  onConfirm,
  onClose,
}: {
  id: string;
  title: string;
  holds: readonly components["schemas"]["TaskResponse"][];
  onConfirm: () => void;
  onClose: () => void;
}) {
  const [openedAt] = useState(() => Date.now());
  // The second click of the double click that opened this must not answer it.
  const confirm = () => Date.now() - openedAt >= SETTLE_MS && onConfirm();
  const names = together.format(holds.map((held) => shortId(held.id)));
  return (
    <Dialog title={words.cancelTitle(shortId(id), title)} onClose={onClose}>
      <p>{holds.length > 0 ? words.unblocked(names) : words.noneWaits}</p>
      <div className="dialog-actions">
        {/* First, so the focus starts on the choice that changes nothing. */}
        <button type="button" className="btn ghost" onClick={onClose}>
          {words.keep}
        </button>
        <button type="button" className="btn primary" onClick={confirm}>
          {words.approveCancel}
        </button>
      </div>
    </Dialog>
  );
}
