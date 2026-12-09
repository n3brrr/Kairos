/** The brand mark: a sphere of dots, drawn once. With no 2D context it draws nothing. */
export function drawSphere(canvas: HTMLCanvasElement): void {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const size = 36;
  const ratio = globalThis.devicePixelRatio || 1;
  canvas.width = size * ratio;
  canvas.height = size * ratio;
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = getComputedStyle(canvas).color || "#f5f5f5";
  const unit = size / 40;
  for (let i = 0; i < 130; i += 1) {
    const y = 1 - (i / 129) * 2;
    const ring = Math.sqrt(1 - y * y);
    const a = i * Math.PI * (3 - Math.sqrt(5));
    const z = Math.sin(a) * ring;
    if (z < -0.1) continue;
    ctx.globalAlpha = 0.35 + Math.max(z, 0) * 0.65;
    ctx.beginPath();
    ctx.arc(
      size / 2 + Math.cos(a) * ring * 17 * unit,
      size / 2 + y * 17 * unit,
      (0.5 + Math.max(z, 0) * 0.9) * unit,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
}
