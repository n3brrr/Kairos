import { useEffect, useRef } from "react";
import { drawRibbon } from "./drawRibbon";

/** Beside a page title, from where its words end. Decorative: always hidden from readers. */
export function Ribbon() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    return drawRibbon(canvas, { startX: 0 });
  }, []);
  // biome-ignore lint/a11y/noAriaHiddenOnFocusable: a canvas is not focusable; it is decoration
  return <canvas ref={ref} className="ribbon" aria-hidden="true" />;
}
