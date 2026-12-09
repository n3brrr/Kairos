import { prefersReducedMotion } from "../../lib/motion";

const COUNT = 1800;

const rnd = (n: number): number => {
  const s = Math.sin(n * 127.1) * 43758.5453;
  return s - Math.floor(s);
};

interface Dot {
  hx: number;
  hy: number;
  x: number;
  y: number;
  a: number;
  s: number;
}

/**
 * A particle ribbon: it gathers once, then moves only when the pointer pushes it. Returns a
 * function that stops it. With no 2D context, or with reduced motion, nothing animates.
 */
export function drawRibbon(canvas: HTMLCanvasElement, opts: { startX: number }): () => void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return () => undefined;
  const still = prefersReducedMotion();
  const host = canvas.parentElement ?? canvas;
  let raf = 0;
  let mouse: { x: number; y: number } | null = null;
  let dots: Dot[] = [];
  let w = 0;
  let h = 0;

  const paint = (move: boolean): boolean => {
    let moving = false;
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = getComputedStyle(canvas).color || "#f5f5f5";
    for (const d of dots) {
      let tx = d.hx;
      let ty = d.hy;
      if (mouse) {
        const dx = d.hx - mouse.x;
        const dy = d.hy - mouse.y;
        const far = Math.hypot(dx, dy);
        if (far < 60) {
          const push = (60 - far) / (far || 1);
          tx += dx * push;
          ty += dy * push;
        }
      }
      if (move) {
        d.x += (tx - d.x) * 0.12;
        d.y += (ty - d.y) * 0.12;
        if (Math.abs(tx - d.x) + Math.abs(ty - d.y) > 0.4) moving = true;
      }
      ctx.globalAlpha = d.a;
      ctx.fillRect(d.x, d.y, d.s, d.s);
    }
    return moving;
  };

  const frame = () => {
    raf = paint(true) ? requestAnimationFrame(frame) : 0;
  };
  const run = () => {
    if (!raf && !still) raf = requestAnimationFrame(frame);
  };

  const build = () => {
    const ratio = globalThis.devicePixelRatio || 1;
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    canvas.width = w * ratio;
    canvas.height = h * ratio;
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    dots = Array.from({ length: COUNT }, (_, i) => {
      const u = rnd(i);
      const spread = (rnd(i + 7000) - 0.5) * 2;
      const thick = 4 + 20 * Math.abs(Math.sin(u * 7 + 1));
      const x = opts.startX + u * Math.max(0, w - opts.startX);
      const y = h / 2 + Math.sin(u * 11) * h * 0.24 + spread ** 3 * thick;
      return {
        hx: x,
        hy: y,
        x: still ? x : x + (rnd(i + 1) - 0.5) * 90,
        y: still ? y : rnd(i + 2) * h,
        a: 0.12 + (1 - Math.abs(spread)) * 0.6,
        s: rnd(i + 3000) > 0.96 ? 2.4 : 1.2,
      };
    });
    if (still) paint(false);
    else run();
  };

  const onMove = (e: PointerEvent) => {
    const box = canvas.getBoundingClientRect();
    mouse = { x: e.clientX - box.x, y: e.clientY - box.y };
    run();
  };
  const onLeave = () => {
    mouse = null;
    run();
  };

  build();
  const watcher = typeof ResizeObserver === "function" ? new ResizeObserver(build) : null;
  watcher?.observe(host);
  if (!still) {
    host.addEventListener("pointermove", onMove);
    host.addEventListener("pointerleave", onLeave);
  }

  return () => {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    watcher?.disconnect();
    host.removeEventListener("pointermove", onMove);
    host.removeEventListener("pointerleave", onLeave);
  };
}
