import { type ReactNode, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import "./ui.css";

const DELAY_MS = 350;

/**
 * The full text of what is cut or only an icon: after 350 ms, on hover and on focus.
 * With `onlyWhenCut` it says nothing about text that fits.
 */
export function Tooltip({
  text,
  onlyWhenCut = false,
  children,
}: {
  text: string;
  onlyWhenCut?: boolean;
  children: ReactNode;
}) {
  const host = useRef<HTMLSpanElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [at, setAt] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => () => clearTimeout(timer.current), []);

  const cut = () => {
    const target = host.current?.firstElementChild;
    // Clamped lines are cut in height; a pixel of it is only rounding.
    return (
      !!target &&
      (target.scrollWidth > target.clientWidth || target.scrollHeight > target.clientHeight + 1)
    );
  };
  const arm = () => {
    clearTimeout(timer.current);
    timer.current = setTimeout(() => {
      if (onlyWhenCut && !cut()) return;
      // The wrapper has no box of its own (display: contents): the child is what is pointed at.
      const box = host.current?.firstElementChild?.getBoundingClientRect();
      setAt({ x: box?.left ?? 0, y: (box?.bottom ?? 0) + 6 });
    }, DELAY_MS);
  };
  const disarm = () => {
    clearTimeout(timer.current);
    setAt(null);
  };

  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: it only listens; the child is the control
    <span
      ref={host}
      className="tipwrap"
      data-tip={text}
      onPointerEnter={arm}
      onPointerLeave={disarm}
      onPointerDown={disarm}
      onFocus={arm}
      onBlur={disarm}
      onKeyDown={(event) => event.key === "Escape" && disarm()}
    >
      {children}
      {at &&
        createPortal(
          <div className="tip" role="tooltip" style={{ left: at.x, top: at.y }}>
            {text}
          </div>,
          document.body,
        )}
    </span>
  );
}
