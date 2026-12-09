import { useEffect, useRef } from "react";
import { drawSphere } from "./drawSphere";

/** The brand mark. Decorative: always hidden from readers. */
export function Sphere() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (ref.current) drawSphere(ref.current);
  }, []);
  // biome-ignore lint/a11y/noAriaHiddenOnFocusable: a canvas is not focusable; it is decoration
  return <canvas ref={ref} className="sphere" width={36} height={36} aria-hidden="true" />;
}
