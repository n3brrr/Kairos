import { prefersReducedMotion } from "../../lib/motion";

const DOTS = 22;

/** A burst of dots from `origin`: the confirmation of a decision the server already accepted. */
export function burst(origin: HTMLElement, tone: "ok" | "error"): void {
  if (prefersReducedMotion() || typeof origin.getBoundingClientRect !== "function") return;
  const box = origin.getBoundingClientRect();
  const color = tone === "ok" ? "var(--green)" : "var(--red)";
  for (let i = 0; i < DOTS; i += 1) {
    const dot = document.createElement("i");
    const angle = (i / DOTS) * Math.PI * 2;
    const reach = 34 + (i % 4) * 14;
    const size = 3 + (i % 3);
    dot.setAttribute("aria-hidden", "true");
    dot.style.cssText = `position:fixed;z-index:70;left:${box.x + box.width / 2}px;top:${box.y + box.height / 2}px;width:${size}px;height:${size}px;border-radius:50%;background:${color};pointer-events:none`;
    document.body.append(dot);
    if (typeof dot.animate !== "function") {
      dot.remove();
      continue;
    }
    dot.animate(
      [
        { transform: "translate(0,0)", opacity: 1 },
        {
          transform: `translate(${Math.cos(angle) * reach * 1.6}px,${Math.sin(angle) * reach}px)`,
          opacity: 0,
        },
      ],
      { duration: 620, easing: "cubic-bezier(.1,.7,.3,1)" },
    ).onfinish = () => dot.remove();
  }
}
